/**
 * Accounts team inbox for payment amount mismatches and owner queries.
 * Set ACCOUNTS_TEAM_EMAIL in fleet-api/.env so the address can change
 * without a code edit. Restart the API after changing it.
 */
export function accountsTeamEmail() {
  const email = String(process.env.ACCOUNTS_TEAM_EMAIL || "").trim();
  return email.includes("@") ? email : "";
}
