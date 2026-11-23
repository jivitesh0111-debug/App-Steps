/**
 * src/lib/otp-utils.ts
 * Pure helpers for 6-digit OTP code validation, sanitization, and formatting.
 */

/**
 * Pure helper to sanitize OTP input strings:
 * Removes all non-numeric characters and truncates to 6 characters.
 */
export function sanitizeOtpCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9]/g, '').slice(0, 6);
}

/**
 * Evaluates whether an OTP code is complete (exactly 6 numeric digits).
 */
export function isOtpComplete(raw: unknown): boolean {
  return sanitizeOtpCode(raw).length === 6;
}
