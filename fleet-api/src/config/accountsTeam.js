/**
 * Accounts team inbox for payment amount mismatches and owner queries.
 *
 * Paste the accounts email between the quotes below when you have it.
 * Example: const ACCOUNTS_TEAM_EMAIL_IN_CODE = "accounts@example.com";
 *
 * ACCOUNTS_TEAM_EMAIL in fleet-api/.env overrides this value when set.
 */
const ACCOUNTS_TEAM_EMAIL_IN_CODE = "";

export function accountsTeamEmail() {
  const fromEnv = String(process.env.ACCOUNTS_TEAM_EMAIL || "").trim();
  const fromCode = String(ACCOUNTS_TEAM_EMAIL_IN_CODE || "").trim();
  const email = fromEnv || fromCode;
  return email.includes("@") ? email : "";
}
