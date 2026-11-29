/**
 * Who may create an account (SIGNUP_ALLOWLIST, comma separated). Empty: anyone, as in development.
 * Online in phase A it holds only Simone's address, so nobody else can sign up; invited people still get in.
 */
export function signupAllowed(email: string, list = process.env.SIGNUP_ALLOWLIST): boolean {
  const allowed = (list ?? '')
    .split(',')
    .map(a => a.trim().toLowerCase())
    .filter(Boolean)
  return allowed.length === 0 || allowed.includes(email.trim().toLowerCase())
}
