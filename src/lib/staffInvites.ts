import crypto from "crypto";
import { signSessionToken, verifySessionToken } from "@/lib/jwt";
import { hashPassword } from "@/lib/authUtils";

export const MIN_STAFF_PASSWORD_LENGTH = 8;

/**
 * Validates minimum password length and returns a bcrypt hash for staff/manager accounts.
 */
export async function validateAndHashStaffPassword(
  rawPassword: string,
): Promise<{ hash?: string; error?: string }> {
  const clean = rawPassword.trim();
  if (clean.length < MIN_STAFF_PASSWORD_LENGTH) {
    return {
      error: `Manager password must be at least ${MIN_STAFF_PASSWORD_LENGTH} characters.`,
    };
  }
  const hash = await hashPassword(clean);
  return { hash };
}

export type StaffActionTokenPurpose = "INVITE" | "RESET_PASSWORD";

export interface StaffActionTokenPayload {
  staffId: string;
  purpose: StaffActionTokenPurpose;
  pwdFingerprint: string;
  storeCode?: string | null;
  role: string;
}

const INVITED_PREFIX = "!INVITED!";

/**
 * Generates an unmatchable passwordHash placeholder for newly invited staff accounts
 * so they cannot log in until they complete password setup via their secure invite link.
 */
export function generateInvitedPasswordPlaceholder(): string {
  return `${INVITED_PREFIX}${crypto.randomBytes(32).toString("hex")}`;
}

export function isStaffInvitedPending(passwordHash?: string | null): boolean {
  return Boolean(passwordHash && passwordHash.startsWith(INVITED_PREFIX));
}

/**
 * Derives a short cryptographic fingerprint from the current passwordHash.
 * Any password change changes this hash, invalidating prior invite/reset tokens (single-use).
 */
export function getPasswordFingerprint(passwordHash: string): string {
  return crypto
    .createHash("sha256")
    .update(passwordHash)
    .digest("hex")
    .slice(0, 20);
}

export async function createStaffActionToken(params: {
  staffId: string;
  purpose: StaffActionTokenPurpose;
  passwordHash: string;
  storeCode?: string | null;
  role: string;
}): Promise<string> {
  const expiresIn = params.purpose === "INVITE" ? "48h" : "1h";
  const payload: StaffActionTokenPayload = {
    staffId: params.staffId,
    purpose: params.purpose,
    pwdFingerprint: getPasswordFingerprint(params.passwordHash),
    storeCode: params.storeCode || null,
    role: params.role,
  };
  return signSessionToken(payload, expiresIn);
}

export async function verifyStaffActionToken(
  token: string,
): Promise<StaffActionTokenPayload | null> {
  if (!token || typeof token !== "string") return null;
  const payload = await verifySessionToken<StaffActionTokenPayload>(token);
  if (
    !payload ||
    !payload.staffId ||
    !payload.pwdFingerprint ||
    (payload.purpose !== "INVITE" && payload.purpose !== "RESET_PASSWORD")
  ) {
    return null;
  }
  return payload;
}

export function getAppBaseUrl(request?: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  }
  if (request) {
    try {
      return new URL(request.url).origin;
    } catch {
      // ignore
    }
  }
  return "http://localhost:3000";
}
