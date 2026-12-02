import { JWTPayload, SignJWT, jwtVerify } from "jose";

const DEV_ONLY_FALLBACK_SECRET =
  "prayog-dev-local-only-secret-do-not-use-in-prod";

function resolveJwtSecretBytes(): Uint8Array | null {
  const configured =
    process.env.AUTH_SECRET?.trim() || process.env.JWT_SECRET?.trim();
  if (configured) {
    return new TextEncoder().encode(configured);
  }
  if (process.env.NODE_ENV !== "production") {
    return new TextEncoder().encode(DEV_ONLY_FALLBACK_SECRET);
  }
  return null;
}

/**
 * Sign a cryptographic JWT session token (HS256)
 */
export async function signSessionToken<T extends object>(
  payload: T,
  expiresIn: string = "7d",
): Promise<string> {
  const secretBytes = resolveJwtSecretBytes();
  if (!secretBytes) {
    throw new Error(
      "AUTH_SECRET or JWT_SECRET environment variable must be configured in production.",
    );
  }

  return await new SignJWT(payload as JWTPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secretBytes);
}

/**
 * Verify a cryptographic JWT session token
 * Returns the decoded payload or null if invalid/expired/forged.
 */
export async function verifySessionToken<T extends object>(
  token: string,
): Promise<T | null> {
  try {
    if (!token || typeof token !== "string") return null;

    // Handle legacy raw JSON gracefully during development only
    if (token.startsWith("{") && token.endsWith("}")) {
      try {
        const parsed = JSON.parse(token);
        if (process.env.NODE_ENV === "development") {
          return parsed as T;
        }
        return null;
      } catch {
        return null;
      }
    }

    const secretBytes = resolveJwtSecretBytes();
    if (!secretBytes) {
      console.error(
        "[JWT] Production secret missing (AUTH_SECRET / JWT_SECRET). Rejecting token.",
      );
      return null;
    }

    const { payload } = await jwtVerify(token, secretBytes);
    return payload as unknown as T;
  } catch {
    return null;
  }
}
