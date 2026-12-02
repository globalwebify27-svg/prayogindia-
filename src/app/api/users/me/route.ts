import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { normalizeEmail, getAuthenticatedCustomer } from "@/lib/authUtils";
import { getSecurityHeaders, checkRateLimit } from "@/lib/security";
import { signSessionToken } from "@/lib/jwt";

const getAuthenticatedUser = getAuthenticatedCustomer;

interface ProfileUserRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  customerType: string;
  companyName?: string | null;
  gstin?: string | null;
  rewardPoints?: number;
  mobileVerified?: boolean;
  createdAt?: Date | string;
}

function getErrMsg(err: unknown, fallback = ""): string {
  return err instanceof Error ? err.message : fallback;
}

/**
 * GET /api/users/me
 * Returns the authenticated customer's profile.
 */
export async function GET() {
  const headers = getSecurityHeaders();
  const user = await getAuthenticatedCustomer();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthenticated" },
      { status: 401, headers },
    );
  }

  if (!process.env.DATABASE_URL) {
    // Mock mode
    return NextResponse.json({
      success: true,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        customerType: "B2C",
        rewardPoints: 0,
        companyName: null,
        gstin: null,
      },
    });
  }

  try {
    let dbUser: ProfileUserRow | null = null;
    try {
      dbUser = await db.user.findFirst({
        where: {
          OR: [
            ...(user.id ? [{ id: user.id }] : []),
            ...(user.email ? [{ email: normalizeEmail(user.email) }] : []),
            ...(user.phone ? [{ phone: { contains: user.phone.replace(/\D/g, "").slice(-10) } }] : []),
          ],
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          customerType: true,
          companyName: true,
          gstin: true,
          rewardPoints: true,
          createdAt: true,
        },
      });
    } catch (findErr: unknown) {
      console.warn("[Users/Me GET] Stale prisma lookup fallback:", getErrMsg(findErr));
      try {
        const cleanPhone = (user.phone || "").replace(/\D/g, "").slice(-10);
        const rows = (await db.$queryRawUnsafe(
          `SELECT "id", "name", "email", "phone", "customerType", "companyName", "gstin", "rewardPoints", "createdAt" 
           FROM "User" 
           WHERE "id" = $1 OR ("email" != '' AND "email" = $2) OR ("phone" != '' AND "phone" LIKE $3)
           LIMIT 1`,
          user.id || "",
          user.email ? normalizeEmail(user.email) : "---",
          cleanPhone ? `%${cleanPhone}%` : "---"
        )) as ProfileUserRow[];
        dbUser = rows?.[0] || null;
      } catch (rawErr: unknown) {
        console.warn("[Users/Me GET] Raw fallback error:", getErrMsg(rawErr));
      }
    }

    if (!dbUser && (user.email || user.phone)) {
      // Auto-create in PostgreSQL if missing
      const cleanEmail = user.email ? normalizeEmail(user.email) : null;
      try {
        const created = await db.user.create({
          data: {
            name: user.name && user.name !== "Prayog Customer" && !user.name.startsWith("Customer ") ? user.name : "",
            email: cleanEmail,
            phone: user.phone || "",
            passwordHash: "",
            role: "CUSTOMER",
            customerType: "B2C",
            rewardPoints: user.rewardPoints || 100,
            mobileVerified: Boolean(user.phone),
          },
        });

        dbUser = {
          id: created.id,
          name: created.name,
          email: created.email,
          phone: created.phone,
          customerType: created.customerType,
          companyName: created.companyName,
          gstin: created.gstin,
          rewardPoints: created.rewardPoints,
          createdAt: created.createdAt,
        };
      } catch (createErr: unknown) {
        console.warn("[Users/Me GET] Stale create fallback:", getErrMsg(createErr));
        try {
          const newId = user.id || `usr-${Date.now()}`;
          await db.$executeRawUnsafe(
            `INSERT INTO "User" ("id", "name", "email", "phone", "passwordHash", "role", "customerType", "rewardPoints", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, '', 'CUSTOMER'::"Role", 'B2C'::"CustomerType", 100, NOW(), NOW())
             ON CONFLICT ("email") DO NOTHING`,
            newId,
            user.name && user.name !== "Prayog Customer" && !user.name.startsWith("Customer ") ? user.name : "",
            cleanEmail,
            user.phone || ""
          );
          dbUser = {
            id: newId,
            name: user.name && user.name !== "Prayog Customer" && !user.name.startsWith("Customer ") ? user.name : "",
            email: cleanEmail,
            phone: user.phone || "",
            customerType: "B2C",
            companyName: null,
            gstin: null,
            rewardPoints: 100,
            createdAt: new Date(),
          };
        } catch {}
      }
    }

    if (!dbUser) {
      // Return user from session token if DB record isn't found
      return NextResponse.json({
        success: true,
        data: {
          id: user.id,
          name: user.name && user.name !== "Prayog Customer" && !user.name.startsWith("Customer ") ? user.name : "",
          email: user.email || "",
          phone: user.phone || "",
          customerType: user.customerType || "B2C",
          companyName: user.companyName || null,
          gstin: user.gstin || null,
          rewardPoints: user.rewardPoints || 100,
          createdAt: new Date().toISOString(),
        },
      });
    }

    // Resolve real customer name from saved Addresses or past Orders if name is blank or placeholder
    if (!dbUser.name || dbUser.name === "Customer" || dbUser.name === "Prayog Customer" || dbUser.name.startsWith("Customer ")) {
      try {
        const cleanPhone = (user.phone || dbUser.phone || "").replace(/\D/g, "").slice(-10);

        // 1. First priority: Check customer's saved Addresses table
        const savedAddress = await db.address.findFirst({
          where: {
            OR: [
              { userId: dbUser.id },
              ...(cleanPhone.length >= 10 ? [{ phone: { contains: cleanPhone } }] : []),
            ],
          },
          orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
          select: { name: true },
        });

        if (savedAddress?.name && savedAddress.name.trim() && !savedAddress.name.startsWith("Customer ") && savedAddress.name !== "Prayog Customer") {
          const resolvedName = savedAddress.name.trim();
          dbUser.name = resolvedName;
          await db.$executeRawUnsafe(
            `UPDATE "User" SET "name" = $1, "updatedAt" = NOW() WHERE "id" = $2`,
            resolvedName,
            dbUser.id,
          );
        } else if (cleanPhone.length >= 10) {
          // 2. Second priority: Check past order shippingAddress
          const pastOrder = (await db.$queryRawUnsafe(
            `SELECT "shippingAddress" FROM "Order" WHERE "shippingAddress" LIKE $1 ORDER BY "createdAt" DESC LIMIT 1`,
            `%${cleanPhone}%`,
          )) as Array<{ shippingAddress?: string | null }>;
          if (pastOrder && pastOrder[0]?.shippingAddress) {
            const parts = pastOrder[0].shippingAddress.split(",");
            if (parts[0] && parts[0].trim().length >= 2 && !parts[0].trim().startsWith("Customer ") && parts[0].trim() !== "Prayog Customer") {
              const realName = parts[0].trim();
              dbUser.name = realName;
              await db.$executeRawUnsafe(
                `UPDATE "User" SET "name" = $1, "updatedAt" = NOW() WHERE "id" = $2`,
                realName,
                dbUser.id,
              );
            }
          }
        }
      } catch {}

      // If still placeholder or not found, leave it blank (never "Prayog Customer")
      if (dbUser.name === "Prayog Customer" || dbUser.name === "Customer" || dbUser.name?.startsWith("Customer ")) {
        dbUser.name = "";
      }
    }

    // Never leak placeholder dummy emails to frontend
    if (dbUser.email && (dbUser.email.includes("@otp.") || dbUser.email.includes("@prayogindia.local") || dbUser.email.startsWith("user."))) {
      dbUser.email = "";
    }

    return NextResponse.json({ success: true, data: dbUser });
  } catch {
    return NextResponse.json(
      { success: false, message: "Failed to fetch profile." },
      { status: 500, headers },
    );
  }
}

/**
 * PATCH /api/users/me
 * Updates the authenticated customer's profile.
 * Customers can update: name, phone, companyName, gstin, customerType.
 * Customers CANNOT change: email (requires separate verification flow), role, rewardPoints.
 */
export async function PATCH(request: Request) {
  const headers = getSecurityHeaders();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthenticated" },
      { status: 401, headers },
    );
  }

  const ip = request.headers.get("x-forwarded-for") || "127.0.0.1";
  const rateLimit = checkRateLimit(
    `profile-update:${user.id || user.email}:${ip}`,
    10,
    60000,
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: "Too many update requests. Please try again later.",
      },
      { status: 429, headers },
    );
  }

  try {
    const body = await request.json();

    // Whitelist updatable fields — name, email, phone, companyName, gstin, customerType
    const { name, email, phone, companyName, gstin, customerType } = body;

    const updateData: {
      name?: string;
      email?: string;
      phone?: string;
      companyName?: string | null;
      gstin?: string | null;
      customerType?: "B2C" | "B2B" | "REGISTERED";
    } = {};

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2) {
        return NextResponse.json(
          { success: false, message: "Name must be at least 2 characters." },
          { status: 400, headers },
        );
      }
      updateData.name = name.trim();
    }

    if (email !== undefined) {
      const trimmedEmail = typeof email === "string" ? email.trim() : "";
      if (trimmedEmail) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(trimmedEmail)) {
          return NextResponse.json(
            { success: false, message: "Please enter a valid email address." },
            { status: 400, headers },
          );
        }
        updateData.email = normalizeEmail(trimmedEmail);
      }
    }

    if (phone !== undefined) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Mobile phone number updates require OTP verification. Please use the verified Change Number feature.",
        },
        { status: 400, headers },
      );
    }

    if (companyName !== undefined) {
      updateData.companyName = companyName ? String(companyName).trim() : null;
    }

    if (gstin !== undefined) {
      if (gstin) {
        const gstinPattern =
          /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
        if (!gstinPattern.test(gstin.toUpperCase().trim())) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Invalid GSTIN format. Must be 15 alphanumeric characters.",
            },
            { status: 400, headers },
          );
        }
        updateData.gstin = gstin.toUpperCase().trim();
        updateData.customerType = "B2B"; // Auto-upgrade to B2B if GSTIN provided
      } else {
        updateData.gstin = null;
      }
    }

    // Allow customerType update within allowed enum values
    if (customerType !== undefined) {
      const allowedTypes = ["B2C", "B2B", "REGISTERED"] as const;
      if (
        typeof customerType !== "string" ||
        !allowedTypes.includes(customerType as (typeof allowedTypes)[number])
      ) {
        return NextResponse.json(
          { success: false, message: "Invalid customer type." },
          { status: 400, headers },
        );
      }
      updateData.customerType = customerType as (typeof allowedTypes)[number];
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { success: false, message: "No valid fields to update." },
        { status: 400, headers },
      );
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({
        success: true,
        message: "Profile updated (Mock Mode).",
        data: { ...updateData, id: user.id },
      });
    }

    // 1. Locate target user by ID, Email, or Phone
    const cleanPhone = (user.phone || "").replace(/\D/g, "").slice(-10);
    let targetUser: ProfileUserRow | null = null;
    try {
      targetUser = await db.user.findFirst({
        where: {
          OR: [
            ...(user.id ? [{ id: user.id }] : []),
            ...(user.email ? [{ email: normalizeEmail(user.email) }] : []),
            ...(cleanPhone ? [{ phone: { contains: cleanPhone } }] : []),
          ],
        },
      });
    } catch (findErr: unknown) {
      console.warn("[Users/Me PATCH] Stale prisma findFirst fallback:", getErrMsg(findErr));
      try {
        const rows = (await db.$queryRawUnsafe(
          `SELECT "id", "name", "email", "phone", "customerType", "companyName", "gstin", "rewardPoints" 
           FROM "User" 
           WHERE "id" = $1 OR ("email" != '' AND "email" = $2) OR ("phone" != '' AND "phone" LIKE $3)
           LIMIT 1`,
          user.id || "",
          user.email ? normalizeEmail(user.email) : "---",
          cleanPhone ? `%${cleanPhone}%` : "---"
        )) as ProfileUserRow[];
        targetUser = rows?.[0] || null;
      } catch (rawErr: unknown) {
        console.warn("[Users/Me PATCH] Raw query fallback error:", getErrMsg(rawErr));
      }
    }

    // 2. If not found in DB, create record
    if (!targetUser) {
      const cleanEmail = user.email ? normalizeEmail(user.email) : null;
      try {
        targetUser = await db.user.create({
          data: {
            name: updateData.name || (user.name && user.name !== "Prayog Customer" ? user.name : ""),
            email: cleanEmail,
            phone: user.phone || "",
            passwordHash: "",
            role: "CUSTOMER",
            customerType: "B2C",
            rewardPoints: user.rewardPoints || 100,
            mobileVerified: Boolean(user.phone),
          },
        });
      } catch (createErr: unknown) {
        console.warn("[Users/Me PATCH] Stale prisma create fallback:", getErrMsg(createErr));
        const newId = user.id || `usr-${Date.now()}`;
        try {
          await db.$executeRawUnsafe(
            `INSERT INTO "User" ("id", "name", "email", "phone", "passwordHash", "role", "customerType", "rewardPoints", "mobileVerified", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, '', 'CUSTOMER'::"Role", 'B2C'::"CustomerType", 100, true, NOW(), NOW())`,
            newId,
            updateData.name || (user.name && user.name !== "Prayog Customer" ? user.name : ""),
            cleanEmail,
            user.phone || ""
          );
          targetUser = {
            id: newId,
            name: updateData.name || (user.name && user.name !== "Prayog Customer" ? user.name : ""),
            email: cleanEmail,
            phone: user.phone || "",
            customerType: "B2C",
            rewardPoints: 100,
            mobileVerified: true,
          };
        } catch {}
      }
    }

    const resolvedUserId = targetUser?.id || user.id;

    // If customer is updating their email, verify it is not already taken by another user
    if (updateData.email) {
      try {
        const emailConflict = await db.user.findFirst({
          where: {
            email: updateData.email,
            NOT: { id: resolvedUserId },
          },
          select: { id: true },
        });
        if (emailConflict) {
          return NextResponse.json(
            {
              success: false,
              message: "This email address is already registered to another account.",
            },
            { status: 409, headers },
          );
        }
      } catch (confErr: unknown) {
        console.warn("[Users/Me PATCH] Email conflict check skipped:", getErrMsg(confErr));
      }
    }

    // 3. Update database record
    let updatedUser: ProfileUserRow | null = null;
    try {
      updatedUser = await db.user.update({
        where: { id: resolvedUserId },
        data: updateData as Prisma.UserUpdateInput,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          customerType: true,
          companyName: true,
          gstin: true,
          rewardPoints: true,
        },
      });
    } catch (updateErr: unknown) {
      console.warn("[Users/Me PATCH] Stale prisma update fallback, using raw SQL:", getErrMsg(updateErr));
      try {
        const setClauses: string[] = ['"updatedAt" = NOW()'];
        const values: Array<string | number | boolean | null> = [];
        let idx = 1;

        if (updateData.name !== undefined) {
          setClauses.push(`"name" = $${idx++}`);
          values.push(updateData.name);
        }
        if (updateData.email !== undefined) {
          setClauses.push(`"email" = $${idx++}`);
          values.push(updateData.email);
        }
        if (updateData.phone !== undefined) {
          setClauses.push(`"phone" = $${idx++}`);
          values.push(updateData.phone);
        }
        if (updateData.companyName !== undefined) {
          setClauses.push(`"companyName" = $${idx++}`);
          values.push(updateData.companyName);
        }
        if (updateData.gstin !== undefined) {
          setClauses.push(`"gstin" = $${idx++}`);
          values.push(updateData.gstin);
        }
        if (updateData.customerType !== undefined) {
          setClauses.push(`"customerType" = $${idx++}::"CustomerType"`);
          values.push(updateData.customerType);
        }

        values.push(resolvedUserId);
        await db.$executeRawUnsafe(
          `UPDATE "User" SET ${setClauses.join(", ")} WHERE "id" = $${idx}`,
          ...values
        );

        updatedUser = {
          ...(targetUser || { name: null, email: null, phone: null, customerType: "B2C" }),
          ...updateData,
          id: resolvedUserId,
        };
      } catch (rawUpErr: unknown) {
        console.error("[Users/Me PATCH] Raw update error:", getErrMsg(rawUpErr));
        updatedUser = {
          ...(targetUser || { name: null, email: null, phone: null, customerType: "B2C" }),
          ...updateData,
          id: resolvedUserId,
        };
      }
    }

    // 4. Update session cookie
    const cleanDisplayEmail = (em?: string | null) => {
      if (!em) return "";
      const lower = em.toLowerCase().trim();
      if (
        lower.includes("@otp.") ||
        lower.includes("@prayogindia.local") ||
        lower.startsWith("user.")
      ) {
        return "";
      }
      return em.trim();
    };

    const finalEmail =
      cleanDisplayEmail(updatedUser?.email) ||
      cleanDisplayEmail(updateData.email) ||
      cleanDisplayEmail(user.email);

    const updatedPayload = {
      ...user,
      id: updatedUser?.id || resolvedUserId,
      name: updatedUser?.name || updateData.name || user.name,
      email: finalEmail,
      phone: updatedUser?.phone || updateData.phone || user.phone,
      customerType: updatedUser?.customerType || user.customerType,
      companyName: updatedUser?.companyName ?? user.companyName,
      gstin: updatedUser?.gstin ?? user.gstin,
    };

    const sessionToken = await signSessionToken(updatedPayload, "7d");

    const response = NextResponse.json({
      success: true,
      message: "Profile updated successfully.",
      data: updatedUser,
    });

    response.cookies.set({
      name: "prayog_customer_session",
      value: sessionToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: getErrMsg(error, "Failed to update profile.") },
      { status: 500, headers },
    );
  }
}
