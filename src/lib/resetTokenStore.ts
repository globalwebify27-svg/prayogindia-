export interface ResetTokenPayload {
  code: string;
  userId: string;
  email?: string;
  phone?: string;
  expiresAt: number;
}

const globalForResetTokens = globalThis as unknown as {
  passwordResetTokens?: Map<string, ResetTokenPayload>;
};

export const RESET_TOKENS: Map<string, ResetTokenPayload> =
  globalForResetTokens.passwordResetTokens || new Map();

if (process.env.NODE_ENV !== "production") {
  globalForResetTokens.passwordResetTokens = RESET_TOKENS;
}
