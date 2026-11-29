import bcrypt from "bcryptjs";
import { AUTH_COOKIE_NAME, AuthSessionUser } from "@/lib/authConstants";
import { verifySessionToken } from "@/lib/jwt";

export { AUTH_COOKIE_NAME };
export type { AuthSessionUser };

/**
 * Utility: Normalize email address to lowercase and strip leading/trailing spaces
 * Prevents duplicate accounts caused by casing differences (User@Domain.com vs user@domain.com)
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Utility: Securely Hash Plaintext Password using bcryptjs with salt round 10
 */
export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 10);
}

/**
 * Utility: Verify Plaintext Password against stored bcrypt hash
 */
export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

/**
 * Helper to build safe user payload excluding password hashes
 */
export function sanitizeUser(user: {
  id: string;
  name: string;
  email?: string | null;
  phone: string;
  mobileVerified?: boolean;
  role?: string;
  customerType?: string;
  companyName?: string | null;
  gstin?: string | null;
  rewardPoints?: number;
}): AuthSessionUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email || "",
    phone: user.phone,
    mobileVerified: Boolean(user.mobileVerified),
    role: user.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
    customerType: user.customerType || "Registered Customer",
    companyName: user.companyName ?? null,
    gstin: user.gstin ?? null,
    rewardPoints: typeof user.rewardPoints === "number" ? user.rewardPoints : 100,
  };
}

/**
 * Get and verify current authenticated customer from session cookie
 */
export async function getAuthenticatedCustomer(): Promise<AuthSessionUser | null> {
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(AUTH_COOKIE_NAME);
    if (!sessionCookie?.value) return null;
    return await verifySessionToken<AuthSessionUser>(sessionCookie.value);
  } catch {
    return null;
  }
}
