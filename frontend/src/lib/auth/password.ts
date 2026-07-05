// Password policy shared by signup, change-password, and any future
// server route that mints or rotates a password. Mirror of the Supabase
// dashboard password policy — client validates for fast feedback, server
// re-validates so a bypassed client can't push a weak password through.
export const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/

export const PASSWORD_ERROR_MSG =
  'Password must be 8+ chars with uppercase, lowercase, number, and symbol.'

export function validatePassword(password: string): string | null {
  return PASSWORD_RE.test(password) ? null : PASSWORD_ERROR_MSG
}
