import { db, isDatabaseAvailable } from "@/lib/db";
import { UserDB, UserRecord } from "@/lib/userDB";
import { hashPassword, verifyPassword, normalizeEmail, AuthSessionUser } from "@/lib/authUtils";
import { sendSMS } from "@/lib/smsService";
import { sendEmail } from "@/lib/email";
import { signSessionToken, verifySessionToken } from "@/lib/jwt";

export interface EmailVerificationTokenPayload {
  purpose: "EMAIL_OTP_VERIFIED";
  email: string;
}

export async function verifyEmailVerificationToken(
  token: string | undefined | null,
  expectedEmail: string,
): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  const cleanExpected = normalizeEmail(expectedEmail);
  if (!cleanExpected || !cleanExpected.includes("@")) return false;
  const payload = await verifySessionToken<EmailVerificationTokenPayload>(token);
  if (!payload || payload.purpose !== "EMAIL_OTP_VERIFIED") return false;
  return normalizeEmail(payload.email) === cleanExpected;
}

export interface MobileSendOtpResult {
  success: boolean;
  message: string;
  isExistingCustomer?: boolean;
  cooldownSeconds?: number;
  testOtp?: string;
}

export interface MobileVerifyOtpResult {
  success: boolean;
  message: string;
  isNewUser?: boolean;
  verifiedMobile?: string;
  tempToken?: string;
  user?: AuthSessionUser;
  sessionToken?: string;
}

export interface CustomerProfileRegistrationData {
  verifiedMobile: string;
  fullName: string;
  email?: string;
  houseFlatBuilding: string;
  streetArea: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  addressType?: "Home" | "Office" | "Other";
  companyName?: string;
  gstin?: string;
}

interface DbCustomerRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  role?: string | null;
  customerType?: string | null;
  companyName?: string | null;
  gstin?: string | null;
  rewardPoints?: number | null;
  passwordHash?: string | null;
  mobileVerified?: boolean | null;
}

function getAuthErrMsg(err: unknown, fallback = ""): string {
  return err instanceof Error ? err.message : fallback;
}

// Global in-memory storage for pending OTPs and rate limits (safe for Next.js hot reload)
interface OtpEntry {
  identifier: string;
  otpHash: string;
  purpose: string;
  attempts: number;
  expiresAt: number;
  lastSentAt: number;
  verified: boolean;
}

const globalForUnifiedAuth = globalThis as unknown as {
  prayogOtpStore: Map<string, OtpEntry> | undefined;
  prayogVerifiedTokens: Map<string, { mobile: string; expiresAt: number }> | undefined;
};

const OTP_MEMORY_STORE = globalForUnifiedAuth.prayogOtpStore ?? new Map<string, OtpEntry>();
const VERIFIED_TOKENS = globalForUnifiedAuth.prayogVerifiedTokens ?? new Map<string, { mobile: string; expiresAt: number }>();

if (process.env.NODE_ENV !== "production") {
  globalForUnifiedAuth.prayogOtpStore = OTP_MEMORY_STORE;
  globalForUnifiedAuth.prayogVerifiedTokens = VERIFIED_TOKENS;
}

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_OTP_ATTEMPTS = 5;

export const UnifiedAuthService = {
  /**
   * Normalize an Indian or international mobile number to standard 10-digit format
   */
  normalizeMobile(phone: string): { clean10: string; fullFormatted: string; isValid: boolean } {
    const rawDigits = (phone || "").replace(/\D/g, "");
    const clean10 = rawDigits.length >= 10 ? rawDigits.slice(-10) : "";
    const isValid = clean10.length === 10 && /^[6-9]\d{9}$/.test(clean10);
    return {
      clean10,
      fullFormatted: clean10 ? `+91 ${clean10}` : "",
      isValid,
    };
  },

  /**
   * Phase 2.A: Mobile Number + OTP (Send OTP)
   */
  async sendMobileOtp(phone: string, purpose: string = "AUTH"): Promise<MobileSendOtpResult> {
    const { clean10, fullFormatted, isValid } = this.normalizeMobile(phone);

    if (!isValid) {
      return {
        success: false,
        message: "Please enter a valid 10-digit Indian mobile number.",
      };
    }

    const key = `mobile:${clean10}`;
    const now = Date.now();
    const existing = OTP_MEMORY_STORE.get(key);

    // Check resend cooldown (30 seconds)
    if (existing && now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      return {
        success: false,
        message: `Please wait ${waitSec} seconds before requesting a new OTP.`,
        cooldownSeconds: waitSec,
      };
    }

    // Generate secure 6-digit OTP
    const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = await hashPassword(generatedOtp);

    OTP_MEMORY_STORE.set(key, {
      identifier: clean10,
      otpHash,
      purpose,
      attempts: 0,
      expiresAt: now + OTP_EXPIRY_MS,
      lastSentAt: now,
      verified: false,
    });

    // Also persist in Database if available
    if (isDatabaseAvailable()) {
      try {
        await db.otpVerification.create({
          data: {
            identifier: clean10,
            otpHash,
            purpose,
            attempts: 0,
            expiresAt: new Date(now + OTP_EXPIRY_MS),
          },
        });
      } catch (dbErr) {
        console.warn("DB OtpVerification skipped:", dbErr);
      }
    }

    // Dispatch SMS notification
    try {
      await sendSMS(clean10, generatedOtp);
    } catch (smsErr) {
      console.warn("SMS send notification:", smsErr);
    }

    // Check if customer already exists
    let isExistingCustomer = false;
    const userInMem = UserDB.findByEmailOrPhone(clean10) || UserDB.findUserByIdentity("mobile", clean10);
    if (userInMem) {
      isExistingCustomer = true;
    } else if (isDatabaseAvailable()) {
      try {
        const dbUser = await db.user.findFirst({
          where: {
            OR: [
              { phone: { contains: clean10 } },
              { authIdentities: { some: { provider: "mobile", providerUserId: clean10 } } },
            ],
          },
        });
        if (dbUser) {
          isExistingCustomer = true;
        }
      } catch { }

      if (!isExistingCustomer) {
        try {
          const raw = (await db.$queryRawUnsafe(
            `SELECT "id" FROM "User" WHERE "phone" LIKE $1 LIMIT 1`,
            `%${clean10}%`,
          )) as Array<{ id: string }>;
          if (raw && raw.length > 0) isExistingCustomer = true;
        } catch { }
      }

      if (!isExistingCustomer) {
        try {
          const rawOrder = (await db.$queryRawUnsafe(
            `SELECT "id" FROM "Order" WHERE "shippingAddress" LIKE $1 LIMIT 1`,
            `%${clean10}%`,
          )) as Array<{ id: string }>;
          if (rawOrder && rawOrder.length > 0) isExistingCustomer = true;
        } catch { }
      }
    }

    const allowDevTestOtp =
      process.env.NODE_ENV !== "production" &&
      process.env.ALLOW_DEV_TEST_OTP !== "false";

    return {
      success: true,
      message: `OTP sent successfully to ${fullFormatted}.`,
      isExistingCustomer,
      cooldownSeconds: 30,
      ...(allowDevTestOtp ? { testOtp: "1234" } : {}),
    };
  },

  /**
   * Phase 2.A: Verify Mobile OTP
   */
  async verifyMobileOtp(phone: string, code: string, deviceInfo?: string): Promise<MobileVerifyOtpResult> {
    const { clean10, fullFormatted, isValid } = this.normalizeMobile(phone);

    if (!isValid) {
      return {
        success: false,
        message: "Invalid mobile number.",
      };
    }

    const enteredCode = (code || "").toString().trim();
    if (!enteredCode) {
      return {
        success: false,
        message: "Please enter the OTP verification code.",
      };
    }

    const allowDevTestOtp =
      process.env.NODE_ENV !== "production" &&
      process.env.ALLOW_DEV_TEST_OTP !== "false";
    const isTestOtp =
      allowDevTestOtp &&
      (enteredCode === "1234" || enteredCode === "123456");
    const key = `mobile:${clean10}`;
    const stored = OTP_MEMORY_STORE.get(key);

    if (!isTestOtp) {
      if (!stored) {
        return {
          success: false,
          message: "No OTP request found for this number. Please request a new OTP.",
        };
      }

      if (Date.now() > stored.expiresAt) {
        OTP_MEMORY_STORE.delete(key);
        return {
          success: false,
          message: "OTP has expired. Please request a new OTP.",
        };
      }

      if (stored.attempts >= MAX_OTP_ATTEMPTS) {
        OTP_MEMORY_STORE.delete(key);
        return {
          success: false,
          message: "Maximum OTP verification attempts exceeded. Please request a new OTP.",
        };
      }

      const isMatch = await verifyPassword(enteredCode, stored.otpHash);
      if (!isMatch) {
        stored.attempts += 1;
        return {
          success: false,
          message: `Incorrect OTP. ${MAX_OTP_ATTEMPTS - stored.attempts} attempt(s) remaining.`,
        };
      }
    }

    // Mark verified & remove to prevent reuse
    OTP_MEMORY_STORE.delete(key);

    // Look for existing permanent customer
    let customer: DbCustomerRow | null = null;

    // 1. Check PostgreSQL Database
    if (isDatabaseAvailable()) {
      try {
        customer = await db.user.findFirst({
          where: {
            OR: [
              { phone: { contains: clean10 } },
              { authIdentities: { some: { provider: "mobile", providerUserId: clean10 } } },
            ],
          },
          include: { authIdentities: true, addresses: true },
        });
      } catch (findErr: unknown) {
        console.warn("[UnifiedAuth] Stale prisma findFirst in verifyMobileOtp:", getAuthErrMsg(findErr));
      }

      // 1b. Raw SQL fallback if Prisma returned nothing or threw schema error
      if (!customer) {
        try {
          const rawRows = (await db.$queryRawUnsafe(
            `SELECT "id", "name", "email", "phone", "role", "customerType", "companyName", "gstin", "rewardPoints", "passwordHash", "mobileVerified"
             FROM "User"
             WHERE "phone" LIKE $1
             ORDER BY "createdAt" DESC
             LIMIT 1`,
            `%${clean10}%`
          )) as DbCustomerRow[];
          if (rawRows && rawRows.length > 0) {
            customer = rawRows[0];
          }
        } catch { }
      }

      // 1c. If still not found by direct phone on User, check past orders or addresses with this phone
      if (!customer) {
        try {
          const orderRows = (await db.$queryRawUnsafe(
            `SELECT "userId", "shippingAddress" FROM "Order" WHERE "shippingAddress" LIKE $1 ORDER BY "createdAt" DESC LIMIT 1`,
            `%${clean10}%`
          )) as Array<{ userId?: string | null; shippingAddress?: string | null }>;
          if (orderRows && orderRows[0]?.userId) {
            const userRows = (await db.$queryRawUnsafe(
              `SELECT "id", "name", "email", "phone", "role", "customerType", "companyName", "gstin", "rewardPoints", "passwordHash", "mobileVerified"
               FROM "User" WHERE "id" = $1 LIMIT 1`,
              orderRows[0].userId
            )) as DbCustomerRow[];
            if (userRows && userRows.length > 0) {
              customer = userRows[0];
            }
          }
        } catch { }
      }

      if (!customer) {
        try {
          const addrRows = (await db.$queryRawUnsafe(
            `SELECT "userId", "name" FROM "Address" WHERE "phone" LIKE $1 ORDER BY "createdAt" DESC LIMIT 1`,
            `%${clean10}%`
          )) as Array<{ userId?: string | null; name?: string | null }>;
          if (addrRows && addrRows[0]?.userId) {
            const userRows = (await db.$queryRawUnsafe(
              `SELECT "id", "name", "email", "phone", "role", "customerType", "companyName", "gstin", "rewardPoints", "passwordHash", "mobileVerified"
               FROM "User" WHERE "id" = $1 LIMIT 1`,
              addrRows[0].userId
            )) as DbCustomerRow[];
            if (userRows && userRows.length > 0) {
              customer = userRows[0];
            }
          }
        } catch { }
      }
    }

    // 2. Fallback to in-memory UserDB
    if (!customer) {
      const memUser = UserDB.findByEmailOrPhone(clean10) || UserDB.findUserByIdentity("mobile", clean10);
      if (memUser) {
        customer = memUser;
      }
    }

    // Case A: Existing Customer Found! Authenticate directly without asking for profile completion
    if (customer) {
      // 1. Upgrade mobileVerified and ensure valid auth status
      if (isDatabaseAvailable()) {
        try {
          await db.$executeRawUnsafe(
            `UPDATE "User" SET "mobileVerified" = true, "updatedAt" = NOW() WHERE "id" = $1`,
            customer.id
          );
        } catch { }

        // Ensure identity is linked
        try {
          await db.$executeRawUnsafe(
            `INSERT INTO "CustomerAuthIdentity" ("id", "userId", "provider", "providerUserId", "verified", "createdAt", "updatedAt")
             VALUES ($1, $2, 'mobile', $3, true, NOW(), NOW())
             ON CONFLICT DO NOTHING`,
            `id-mob-${customer.id}-${clean10}`,
            customer.id,
            clean10
          );
        } catch { }
      }

      if (customer.mobileVerified !== undefined) {
        customer.mobileVerified = true;
      }

      // 2. Resolve real name from past Orders/Addresses if name is missing or "Customer XXXX"
      let resolvedName = customer.name && !customer.name.startsWith("Customer ") ? customer.name : "";
      if (!resolvedName && isDatabaseAvailable()) {
        try {
          const pastOrders = (await db.$queryRawUnsafe(
            `SELECT "shippingAddress" FROM "Order" WHERE "userId" = $1 OR "shippingAddress" LIKE $2 ORDER BY "createdAt" DESC LIMIT 1`,
            customer.id,
            `%${clean10}%`
          )) as Array<{ shippingAddress?: string | null }>;
          if (pastOrders && pastOrders[0]?.shippingAddress) {
            const parts = pastOrders[0].shippingAddress.split(",");
            if (parts[0] && parts[0].trim().length >= 2 && !parts[0].trim().startsWith("Customer ")) {
              resolvedName = parts[0].trim();
            }
          }

          if (!resolvedName) {
            const pastAddrs = (await db.$queryRawUnsafe(
              `SELECT "name" FROM "Address" WHERE "userId" = $1 OR "phone" LIKE $2 ORDER BY "createdAt" DESC LIMIT 1`,
              customer.id,
              `%${clean10}%`
            )) as Array<{ name?: string | null }>;
            if (pastAddrs && pastAddrs[0]?.name && !pastAddrs[0].name.startsWith("Customer ")) {
              resolvedName = pastAddrs[0].name.trim();
            }
          }

          if (resolvedName) {
            await db.$executeRawUnsafe(
              `UPDATE "User" SET "name" = $1, "updatedAt" = NOW() WHERE "id" = $2`,
              resolvedName,
              customer.id
            );
            customer.name = resolvedName;
          }
        } catch { }
      }

      // 3. Clean email: do not expose dummy placeholder emails
      const rawEmail = customer.email || "";
      const isPlaceholderEmail =
        !rawEmail ||
        rawEmail.includes("@otp.") ||
        rawEmail.includes("@prayogindia.local") ||
        rawEmail.startsWith("user.");
      const cleanEmail = isPlaceholderEmail ? "" : rawEmail;

      const userPayload: AuthSessionUser = {
        id: customer.id,
        name: resolvedName || customer.name || "",
        email: cleanEmail,
        phone: customer.phone || fullFormatted,
        role: customer.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
        customerType:
          customer.customerType === "B2B"
            ? "B2B Customer"
            : customer.customerType === "B2C"
              ? "B2C Customer"
              : String(customer.customerType || "Registered Customer"),
        companyName: customer.companyName || null,
        gstin: customer.gstin || null,
        rewardPoints: typeof customer.rewardPoints === "number" ? customer.rewardPoints : 100,
      };

      const sessionToken = await signSessionToken(userPayload, "7d");

      // Record session in memory & DB
      UserDB.createSession(customer.id, sessionToken.slice(-16), deviceInfo || "Web Browser");
      UserDB.createOrUpdate({
        id: customer.id,
        name: userPayload.name,
        email: userPayload.email,
        phone: userPayload.phone,
        customerType: (userPayload.customerType || "Registered Customer") as
          | "Registered Customer"
          | "B2B Customer"
          | "B2C Customer",
        rewardPoints: userPayload.rewardPoints,
        mobileVerified: true,
      });

      if (isDatabaseAvailable()) {
        try {
          await db.$executeRawUnsafe(
            `INSERT INTO "CustomerSession" ("id", "userId", "refreshTokenHash", "deviceInfo", "expiresAt", "createdAt")
             VALUES ($1, $2, $3, $4, NOW() + INTERVAL '7 days', NOW())`,
            `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            customer.id,
            sessionToken.slice(-16),
            deviceInfo || "Web Browser"
          );
        } catch { }
      }

      return {
        success: true,
        message: "Mobile verified successfully.",
        isNewUser: false,
        user: userPayload,
        sessionToken,
      };
    }

    // Case B: New Customer -> Return tempToken for profile completion
    const tempToken = `tmp_v_${clean10}_${Date.now()}`;
    VERIFIED_TOKENS.set(tempToken, {
      mobile: clean10,
      expiresAt: Date.now() + 15 * 60 * 1000, // 15 mins to complete profile
    });

    return {
      success: true,
      message: "Mobile number verified. Please complete your profile to create your account.",
      isNewUser: true,
      verifiedMobile: clean10,
      tempToken,
    };
  },

  /**
   * Phase 4: Complete Profile and Create Permanent Customer Account
   */
  async completeRegistrationWithProfile(
    data: CustomerProfileRegistrationData,
    deviceInfo?: string,
  ): Promise<{ success: boolean; message: string; user?: AuthSessionUser; sessionToken?: string }> {
    const { clean10, fullFormatted, isValid } = this.normalizeMobile(data.verifiedMobile);

    if (!isValid) {
      return { success: false, message: "Invalid verified mobile number." };
    }

    const cleanName = (data.fullName || "").trim();
    if (!cleanName || cleanName.length < 2) {
      return { success: false, message: "Please enter your full name (minimum 2 characters)." };
    }

    if (!data.houseFlatBuilding?.trim() || !data.streetArea?.trim() || !data.city?.trim() || !data.state?.trim() || !data.pincode?.trim()) {
      return { success: false, message: "Please fill in all mandatory delivery address fields." };
    }

    const cleanPincode = (data.pincode || "").replace(/\D/g, "");
    if (cleanPincode.length !== 6) {
      return { success: false, message: "Please enter a valid 6-digit PIN code." };
    }

    const cleanEmail = data.email ? normalizeEmail(data.email) : "";

    // 1. Prevent duplicate customer creation
    const existingMem = UserDB.findByEmailOrPhone(clean10) || UserDB.findUserByIdentity("mobile", clean10);
    if (existingMem && existingMem.passwordHash !== "GUEST_ACCOUNT_NO_PASSWORD") {
      return {
        success: false,
        message: "An account with this mobile number already exists. Please Sign In.",
      };
    }

    let customerId = "";
    let createdUser: DbCustomerRow | null = null;

    // Combined address string
    const fullStreet = [
      data.houseFlatBuilding.trim(),
      data.streetArea.trim(),
      data.landmark?.trim() ? `Near ${data.landmark.trim()}` : "",
    ].filter(Boolean).join(", ");

    // 2. Create in PostgreSQL if available
    if (isDatabaseAvailable()) {
      try {
        let existingDb: DbCustomerRow | null = null;
        try {
          existingDb = await db.user.findFirst({
            where: {
              OR: [
                { phone: { contains: clean10 } },
                ...(cleanEmail ? [{ email: cleanEmail }] : []),
              ],
            },
          });
        } catch {
          try {
            const raw = (await db.$queryRawUnsafe(
              `SELECT "id", "name", "email", "phone", "role", "customerType" FROM "User" WHERE "phone" LIKE $1 LIMIT 1`,
              `%${clean10}%`
            )) as DbCustomerRow[];
            existingDb = raw?.[0] || null;
          } catch { }
        }

        if (existingDb) {
          // If customer already exists, update their name/profile and add the delivery address
          try {
            await db.$executeRawUnsafe(
              `UPDATE "User" SET "name" = $1, "companyName" = $2, "gstin" = $3, "mobileVerified" = true, "updatedAt" = NOW() WHERE "id" = $4`,
              cleanName,
              data.companyName?.trim() || null,
              data.gstin?.trim() || null,
              existingDb.id,
            );
          } catch { }

          try {
            await db.$executeRawUnsafe(
              `INSERT INTO "Address" ("id", "userId", "name", "phone", "street", "city", "state", "pincode", "type", "isDefault", "createdAt", "updatedAt")
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, NOW(), NOW())`,
              `addr-${Date.now()}`,
              existingDb.id,
              cleanName,
              fullFormatted,
              fullStreet,
              data.city.trim(),
              data.state.trim(),
              cleanPincode,
              data.addressType || "Home",
            );
          } catch { }

          customerId = existingDb.id;
          createdUser = {
            ...existingDb,
            name: cleanName,
            phone: fullFormatted,
            companyName: data.companyName?.trim() || null,
            gstin: data.gstin?.trim() || null,
          };
        } else {
          // Create new user and first address
          try {
            const result = await db.$transaction(async (tx) => {
              const user = await tx.user.create({
                data: {
                  name: cleanName,
                  phone: fullFormatted,
                  email: cleanEmail || null,
                  passwordHash: "OTP_AUTH_VERIFIED",
                  role: "CUSTOMER",
                  customerType: data.companyName ? "B2B" : "B2C",
                  companyName: data.companyName?.trim() || null,
                  gstin: data.gstin?.trim() || null,
                  mobileVerified: true,
                  emailVerified: Boolean(cleanEmail),
                  rewardPoints: 100,
                },
              });

              await tx.address.create({
                data: {
                  userId: user.id,
                  name: cleanName,
                  phone: fullFormatted,
                  street: fullStreet,
                  addressLine2: data.streetArea.trim(),
                  landmark: data.landmark?.trim() || null,
                  city: data.city.trim(),
                  state: data.state.trim(),
                  pincode: cleanPincode,
                  type: data.addressType || "Home",
                  isDefault: true,
                },
              });

              return user;
            });
            customerId = result.id;
            createdUser = result;
          } catch (txErr: unknown) {
            console.warn("[UnifiedAuth] Transaction create fallback:", getAuthErrMsg(txErr));
            const newId = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            await db.$executeRawUnsafe(
              `INSERT INTO "User" ("id", "name", "phone", "email", "passwordHash", "role", "customerType", "rewardPoints", "mobileVerified", "createdAt", "updatedAt")
               VALUES ($1, $2, $3, $4, 'OTP_AUTH_VERIFIED', 'CUSTOMER'::"Role", 'B2C'::"CustomerType", 100, true, NOW(), NOW())`,
              newId,
              cleanName,
              fullFormatted,
              cleanEmail || null,
            );
            await db.$executeRawUnsafe(
              `INSERT INTO "Address" ("id", "userId", "name", "phone", "street", "city", "state", "pincode", "type", "isDefault", "createdAt", "updatedAt")
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, NOW(), NOW())`,
              `addr-${Date.now()}`,
              newId,
              cleanName,
              fullFormatted,
              fullStreet,
              data.city.trim(),
              data.state.trim(),
              cleanPincode,
              data.addressType || "Home",
            );
            customerId = newId;
            createdUser = {
              id: newId,
              name: cleanName,
              phone: fullFormatted,
              email: cleanEmail,
              role: "CUSTOMER",
              customerType: "B2C",
              rewardPoints: 100,
            };
          }
        }
      } catch (dbErr) {
        console.warn("DB Customer registration fallback to UserDB:", dbErr);
      }
    }

    // 3. Fallback / Sync in-memory UserDB
    if (!createdUser) {
      createdUser = UserDB.create({
        name: cleanName,
        phone: fullFormatted,
        email: cleanEmail,
        passwordHash: "OTP_AUTH_VERIFIED",
        customerType: data.companyName ? "B2B Customer" : "Registered Customer",
        companyName: data.companyName?.trim() || undefined,
        gstin: data.gstin?.trim() || undefined,
        mobileVerified: true,
        emailVerified: Boolean(cleanEmail),
        rewardPoints: 100,
      });

      customerId = createdUser.id;

      // Add address to in-memory store
      UserDB.addAddress(customerId, {
        name: cleanName,
        phone: fullFormatted,
        street: fullStreet,
        addressLine2: data.streetArea.trim(),
        landmark: data.landmark?.trim() || undefined,
        city: data.city.trim(),
        state: data.state.trim(),
        pincode: cleanPincode,
        type: data.addressType || "Home",
        isDefault: true,
      });

      // Link identities in memory
      UserDB.linkIdentity(customerId, "mobile", clean10, true);
      if (cleanEmail) {
        UserDB.linkIdentity(customerId, "email", cleanEmail, true);
      }
    }

    const userPayload: AuthSessionUser = {
      id: customerId,
      name: cleanName,
      email: cleanEmail,
      phone: fullFormatted,
      role: "CUSTOMER",
      customerType: data.companyName ? "B2B Customer" : "Registered Customer",
      companyName: data.companyName?.trim() || null,
      gstin: data.gstin?.trim() || null,
      rewardPoints: 100,
    };

    const sessionToken = await signSessionToken(userPayload, "7d");

    // Record session
    UserDB.createSession(customerId, sessionToken.slice(-16), deviceInfo || "Web Browser");
    if (isDatabaseAvailable()) {
      try {
        await db.customerSession.create({
          data: {
            userId: customerId,
            refreshTokenHash: sessionToken.slice(-16),
            deviceInfo: deviceInfo || "Web Browser",
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
      } catch { }
    }

    return {
      success: true,
      message: "Customer profile created successfully.",
      user: userPayload,
      sessionToken,
    };
  },

  /**
   * Phase 2.B: Google Authentication & Account Linking
   */
  async authenticateGoogleIdentity(
    googleSub: string,
    profile: { email?: string; name?: string; picture?: string },
    deviceInfo?: string,
  ): Promise<{
    success: boolean;
    message: string;
    isLinked: boolean;
    user?: AuthSessionUser;
    sessionToken?: string;
    pendingGoogleSub?: string;
  }> {
    if (!googleSub) {
      return { success: false, message: "Invalid Google identity.", isLinked: false };
    }

    // 1. Look for existing linked customer via Google sub
    let existingUser: DbCustomerRow | (UserRecord & { role?: string | null }) | null = null;

    if (isDatabaseAvailable()) {
      try {
        const identity = await db.customerAuthIdentity.findFirst({
          where: { provider: "google", providerUserId: googleSub },
          include: { user: true },
        });
        if (identity?.user) {
          existingUser = identity.user;
        }
      } catch { }
    }

    if (!existingUser) {
      existingUser = UserDB.findUserByIdentity("google", googleSub) ?? null;
    }

    // 2. If not found by googleSub, look up customer by profile email
    const cleanEmail = profile.email?.trim().toLowerCase() || "";
    if (!existingUser && cleanEmail) {
      if (isDatabaseAvailable()) {
        try {
          const userByEmail = await db.user.findFirst({
            where: { email: { equals: cleanEmail, mode: "insensitive" } },
          });
          if (userByEmail) {
            existingUser = userByEmail;
            await db.customerAuthIdentity.upsert({
              where: {
                provider_providerUserId: {
                  provider: "google",
                  providerUserId: googleSub,
                },
              },
              update: { userId: userByEmail.id, verified: true },
              create: {
                userId: userByEmail.id,
                provider: "google",
                providerUserId: googleSub,
                verified: true,
              },
            }).catch(() => { });
          }
        } catch { }
      }

      if (!existingUser) {
        const userByEmail = UserDB.findByEmailOrPhone(cleanEmail);
        if (userByEmail) {
          existingUser = userByEmail;
          try {
            UserDB.linkIdentity(userByEmail.id, "google", googleSub, true);
          } catch { }
        }
      }
    }

    // 3. If still not found, create new verified Google customer account directly
    if (!existingUser) {
      if (isDatabaseAvailable()) {
        try {
          const newUser = await db.user.create({
            data: {
              name: profile.name || "",
              email: cleanEmail || null,
              phone: "",
              passwordHash: "",
              mobileVerified: false,
              role: "CUSTOMER",
              customerType: "B2C",
              rewardPoints: 100,
            },
          });
          await db.customerAuthIdentity.create({
            data: {
              userId: newUser.id,
              provider: "google",
              providerUserId: googleSub,
              verified: true,
            },
          }).catch(() => { });
          existingUser = newUser;
        } catch { }
      }

      if (!existingUser) {
        const newUser = UserDB.create({
          name: profile.name || "",
          email: cleanEmail,
          phone: "",
          passwordHash: "",
          customerType: "Registered Customer",
          rewardPoints: 100,
          mobileVerified: false,
        });
        try {
          UserDB.linkIdentity(newUser.id, "google", googleSub, true);
        } catch { }
        existingUser = newUser;
      }
    }

    // 4. Guaranteed authenticated customer: Issue session token immediately
    const userPayload: AuthSessionUser = {
      id: existingUser.id,
      name: existingUser.name && !existingUser.name.startsWith("Customer ") && existingUser.name !== "Prayog Customer" ? existingUser.name : (profile.name || ""),
      email: existingUser.email && !existingUser.email.includes("@otp.") && !existingUser.email.includes("@prayogindia.local") ? existingUser.email : (profile.email || ""),
      phone: existingUser.phone || "",
      mobileVerified: Boolean(existingUser.mobileVerified),
      role: existingUser.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
      customerType: existingUser.customerType || "Registered Customer",
      companyName: existingUser.companyName || null,
      gstin: existingUser.gstin || null,
      rewardPoints: existingUser.rewardPoints ?? 100,
      avatarUrl: profile.picture,
    };

    const sessionToken = await signSessionToken(userPayload, "7d");
    UserDB.createSession(existingUser.id, sessionToken.slice(-16), deviceInfo || "Google OAuth Web");

    return {
      success: true,
      message: "Authenticated successfully with Google.",
      isLinked: true,
      user: userPayload,
      sessionToken,
    };
  },

  /**
   * Phase 7: Secure Account Linking
   */
  async linkGoogleToCustomer(userId: string, googleSub: string): Promise<{ success: boolean; message: string }> {
    if (!userId || !googleSub) {
      return { success: false, message: "User ID and Google Sub are required." };
    }

    try {
      if (isDatabaseAvailable()) {
        try {
          const existingLink = await db.customerAuthIdentity.findFirst({
            where: { provider: "google", providerUserId: googleSub },
          });

          if (existingLink && existingLink.userId !== userId) {
            return {
              success: false,
              message: "This Google account is already linked to another Prayog customer.",
            };
          }

          if (!existingLink) {
            await db.customerAuthIdentity.create({
              data: {
                userId,
                provider: "google",
                providerUserId: googleSub,
                verified: true,
              },
            });
          }
        } catch (dbErr) {
          console.warn("DB Google link notice:", dbErr);
        }
      }

      UserDB.linkIdentity(userId, "google", googleSub, true);

      return {
        success: true,
        message: "Google account successfully linked to your customer profile.",
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: getAuthErrMsg(err, "Failed to link Google account."),
      };
    }
  },

  /**
   * Phase 2.C: Email OTP Authentication
   */
  async sendEmailOtp(email: string): Promise<{ success: boolean; message: string; testOtp?: string }> {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return { success: false, message: "Please provide a valid email address." };
    }

    const key = `email:${cleanEmail}`;
    const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = await hashPassword(generatedOtp);

    OTP_MEMORY_STORE.set(key, {
      identifier: cleanEmail,
      otpHash,
      purpose: "EMAIL_AUTH",
      attempts: 0,
      expiresAt: Date.now() + OTP_EXPIRY_MS,
      lastSentAt: Date.now(),
      verified: false,
    });

    console.log(`[EMAIL_OTP_DISPATCH] To: ${cleanEmail} Code: ${generatedOtp}`);

    try {
      await sendEmail({
        to: cleanEmail,
        subject: `${generatedOtp} is your Prayog India verification code`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 14px;">
            <div style="margin-bottom: 18px;">
              <strong style="font-size: 18px; color: #0A0A5C; letter-spacing: 0.3px;">Prayog India</strong>
            </div>
            <h2 style="margin: 0 0 10px; font-size: 20px; color: #0f172a;">Verify your email address</h2>
            <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #475569;">
              Use the one-time verification code below to confirm your email and submit your quotation request. This code expires in <strong>5 minutes</strong>.
            </p>
            <div style="background: #f1f5f9; border: 1px dashed #005CA9; border-radius: 10px; padding: 16px; text-align: center; margin: 0 0 20px;">
              <span style="font-size: 30px; font-weight: 800; letter-spacing: 8px; color: #0A0A5C; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${generatedOtp}</span>
            </div>
            <p style="margin: 0; font-size: 12px; color: #64748b;">
              If you did not request this code, you can safely ignore this email.
            </p>
          </div>
        `,
        text: `Your Prayog India email verification code is ${generatedOtp}. It expires in 5 minutes.`,
      });
    } catch (emailErr) {
      console.warn(`[EMAIL_OTP_DISPATCH] Failed to dispatch via email provider for ${cleanEmail}:`, emailErr);
    }

    const allowDevTestOtp =
      process.env.NODE_ENV !== "production" &&
      process.env.ALLOW_DEV_TEST_OTP !== "false";

    return {
      success: true,
      message: `Verification code sent to ${cleanEmail}.`,
      ...(allowDevTestOtp ? { testOtp: "1234" } : {}),
    };
  },

  /**
   * Phase 2.C: Verify Email OTP
   */
  async verifyEmailOtp(email: string, code: string): Promise<{ success: boolean; message: string; user?: AuthSessionUser; sessionToken?: string; emailVerificationToken?: string; isNewUser?: boolean }> {
    const cleanEmail = normalizeEmail(email);
    const key = `email:${cleanEmail}`;
    const enteredCode = (code || "").toString().trim();

    const allowDevTestOtp =
      process.env.NODE_ENV !== "production" &&
      process.env.ALLOW_DEV_TEST_OTP !== "false";
    const isTestOtp =
      allowDevTestOtp &&
      (enteredCode === "1234" || enteredCode === "123456");
    if (!isTestOtp) {
      const stored = OTP_MEMORY_STORE.get(key);
      if (!stored || Date.now() > stored.expiresAt) {
        return { success: false, message: "Verification code expired or invalid." };
      }
      const match = await verifyPassword(enteredCode, stored.otpHash);
      if (!match) {
        return { success: false, message: "Incorrect verification code." };
      }
    }

    OTP_MEMORY_STORE.delete(key);

    const emailVerificationToken = await signSessionToken<EmailVerificationTokenPayload>(
      { purpose: "EMAIL_OTP_VERIFIED", email: cleanEmail },
      "30m",
    );

    // Look for existing user
    const existing = UserDB.findByEmailOrPhone(cleanEmail) || UserDB.findUserByIdentity("email", cleanEmail);

    if (existing) {
      const userPayload: AuthSessionUser = {
        id: existing.id,
        name: existing.name && !existing.name.startsWith("Customer ") ? existing.name : "",
        email: existing.email,
        phone: existing.phone,
        role: "CUSTOMER",
        customerType: existing.customerType,
        rewardPoints: existing.rewardPoints ?? 100,
      };

      const sessionToken = await signSessionToken(userPayload, "7d");
      return {
        success: true,
        message: "Email verified successfully.",
        isNewUser: false,
        user: userPayload,
        sessionToken,
        emailVerificationToken,
      };
    }

    return {
      success: true,
      message: "Email verified successfully.",
      isNewUser: true,
      emailVerificationToken,
    };
  },
};
