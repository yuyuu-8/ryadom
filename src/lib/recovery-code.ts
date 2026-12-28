// The recovery code: 20 characters that let a person into their account from
// another phone. Shared by the server (which makes codes) and the app (which
// turns a typed code back into a sign-in), so the two can never disagree.
//
// The first 8 characters name the account, the other 12 are its secret
// (60 random bits, checked by the server behind its sign-in rate limit).
// The alphabet has no 0/O/1/I, so a code can be read aloud or copied by hand.

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 20;
const NAME_LENGTH = 8;
/** Nothing is ever mailed there; `.invalid` can never be a real domain. */
const DOMAIN = 'keys.ryadom.invalid';

/** A fresh code from the system's cryptographic generator. */
export function newRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // 256 is a multiple of 32, so `% 32` keeps the letters uniform.
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % 32]).join('');
}

/** What a person typed, without spaces and dashes, in capitals; look-alikes are forgiven. */
export function normalizeRecoveryCode(typed: string): string {
  return typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .replace(/O/g, 'Q') // there is no O in the alphabet; a typed O can only be a misread Q
    .replace(/I/g, 'J'); // likewise I and J
}

export const isRecoveryCode = (code: string): boolean =>
  code.length === CODE_LENGTH && [...code].every((letter) => CODE_ALPHABET.includes(letter));

/** "ABCDE-FGHJK-LMNPQ-RSTUV": easier to read and to compare. */
export const formatRecoveryCode = (code: string): string => code.match(/.{1,5}/g)?.join('-') ?? code;

/** The sign-in a code stands for; null when the code cannot be one. */
export function recoveryCredentials(typed: string): { email: string; password: string } | null {
  const code = normalizeRecoveryCode(typed);
  if (!isRecoveryCode(code)) return null;
  return {
    email: `k${code.slice(0, NAME_LENGTH).toLowerCase()}@${DOMAIN}`,
    password: code.slice(NAME_LENGTH),
  };
}
