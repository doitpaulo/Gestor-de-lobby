import crypto from "crypto";

export function validSyncReadKey(provided: string, expected: string): boolean {
  if (!provided || expected.trim().length < 32) return false;
  const a = Buffer.from(provided.trim());
  const b = Buffer.from(expected.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
