// This contains navigation state only, never a credential or an identity grant.
const pendingReturn = "daftar_oauth_return";

export function markOAuthDeparture() {
  try { sessionStorage.setItem(pendingReturn, "1"); } catch { /* Optional storage. */ }
}

export function consumeOAuthReturn(): boolean {
  try {
    if (sessionStorage.getItem(pendingReturn) !== "1") return false;
    sessionStorage.removeItem(pendingReturn);
    return true;
  } catch { return false; }
}
