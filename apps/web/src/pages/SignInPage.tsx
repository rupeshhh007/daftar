import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowRight, ArrowLeft, RefreshCw } from "lucide-react";
import { teamApi } from "../api/teamClient";
import { useAuth } from "../context/AuthContext";
import { SubsectionArt } from "../components/SubsectionArt";

export function SignInPage({ initialError }: { initialError?: string }) {
  const auth = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError || null);
  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const returnTo =
        location.pathname === "/join" ? `/join${location.hash}` : "/app";
      await teamApi.sendCode(email.trim().toLowerCase(), returnTo);
      setSent(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Couldn’t send the sign-in link.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="team-entry">
      <section className="team-entry-paper">
        <a className="studio-wordmark" href="/">
          daftar.
        </a>
        <h1>{sent ? "Check your email" : "Sign in"}</h1>
        <form onSubmit={(event) => void send(event)} className="team-form">
          <label htmlFor="signin-email">Email</label>
          <input
            id="signin-email"
            type="email"
            autoComplete="email"
            required
            maxLength={320}
            value={email}
            disabled={sent || busy}
            onChange={(event) => setEmail(event.target.value)}
          />
          {sent && (
            <p role="status">Open the new sign-in link in this browser.</p>
          )}
          {error && <p role="alert">{error}</p>}
          {!sent && (
            <button
              className="studio-button studio-button-primary"
              disabled={busy}
              type="submit"
            >
              {busy ? "Sending…" : "Email sign-in link"}
              <ArrowRight size={18} />
            </button>
          )}
          {sent && (
            <>
              <button
                type="button"
                className="studio-button"
                disabled={busy}
                onClick={() => {
                  void auth?.refresh();
                }}
              >
                Check sign-in
                <RefreshCw size={16} />
              </button>
              <button
                className="subsection-link"
                type="button"
                disabled={busy}
                onClick={() => {
                  setSent(false);
                  setError(null);
                }}
              >
                <ArrowLeft size={16} />
                Use another email or resend
              </button>
            </>
          )}
        </form>
      </section>
      <SubsectionArt kind="directory" />
    </main>
  );
}
