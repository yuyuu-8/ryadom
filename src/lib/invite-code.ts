// Invite codes are 8 characters from an alphabet without look-alikes
// (no 0/O, no 1/I). The same rule is enforced by the database.

export const INVITE_CODE_LENGTH = 8;
const ALLOWED = /[A-HJ-NP-Z2-9]/;

/** Cleans up what a person typed or pasted: upper case, allowed characters only. */
export function normalizeInviteCode(input: string): string {
  let result = '';
  for (const char of input.toUpperCase()) {
    if (ALLOWED.test(char)) result += char;
    if (result.length === INVITE_CODE_LENGTH) break;
  }
  return result;
}

export function isCompleteInviteCode(code: string): boolean {
  return normalizeInviteCode(code).length === INVITE_CODE_LENGTH && code.length === INVITE_CODE_LENGTH;
}

/** "ABCDEFGH" -> "ABCD-EFGH", for showing and reading aloud. */
export function formatInviteCode(code: string): string {
  const clean = normalizeInviteCode(code);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}
