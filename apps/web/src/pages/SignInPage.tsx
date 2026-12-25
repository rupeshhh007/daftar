import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowRight, ArrowLeft, RefreshCw, Github } from "lucide-react";
import { teamApi, TeamRequestError } from "../api/teamClient";
import { markOAuthDeparture } from "../api/authNavigation";
import { useAuth } from "../context/AuthContext";
import { SubsectionArt } from "../components/SubsectionArt";

const retryKey = "daftar_signin_retry_at";
function storedRetry() {
  try {
    const value = Number(sessionStorage.getItem(retryKey));
    return Number.isFinite(value) && value <= Date.now() + 3_600_000
      ? value
      : 0;
  } catch {
    return 0;
  }
}

export function SignInPage({ initialError }: { initialError?: string }) {
  const auth = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<false | "github" | "email">(false);
  const [error, setError] = useState<string | null>(initialError || null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [github, setGithub] = useState(false);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  const returnTo =
    location.pathname === "/join" ? `/join${location.hash}` : "/app";
  useEffect(() => {
    let active = true;
    void teamApi
      .signInOptions()
      .then((options) => {
        if (active) setGithub(options.github);
      })
      .catch(() => {
        if (active) setOptionsFailed(true);
      });
    return () => {
      active = false;
    };
  }, [optionsAttempt]);
  async function signInWithGithub() {
    if (busy) return;
    setBusy("github");
    setError(null);
    try {
      const started = await teamApi.githubSignIn(returnTo);
      const target = new URL(started.authorization_url);
      if (
        target.protocol !== "https:" ||
        !target.pathname.endsWith("/auth/v1/authorize")
      )
        throw new Error("Couldn’t start GitHub sign-in.");
      markOAuthDeparture();
      window.location.assign(target.href);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Couldn’t start GitHub sign-in.",
      );
      setBusy(false);
    }
  }
  const [retryAt, setRetryAt] = useState(storedRetry);
  const [now, setNow] = useState(Date.now);
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  useEffect(() => {
    if (retryAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  function cooldown(seconds: number) {
    const until = Date.now() + seconds * 1000;
    setNow(Date.now());
    setRetryAt(until);
    try {
      sessionStorage.setItem(retryKey, String(until));
    } catch {
      /* Optional retry preference. */
    }
  }
  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy || remaining > 0) return;
    setBusy("email");
    setError(null);
    try {
      await teamApi.sendCode(email.trim().toLowerCase(), returnTo);
      setSent(true);
      cooldown(60);
    } catch (cause) {
      if (cause instanceof TeamRequestError && cause.retryAfter)
        cooldown(cause.retryAfter);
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
        {optionsFailed && (
          <div>
            <p role="alert">Couldn’t load GitHub sign-in.</p>
            <button type="button" className="studio-button" onClick={() => {
              setOptionsFailed(false);
              setOptionsAttempt(n => n + 1);
            }}>Retry sign-in options</button>
          </div>
        )}
        {github && (
          <button
            type="button"
            className="studio-button"
            disabled={!!busy}
            onClick={() => void signInWithGithub()}
          >
            <Github size={18} />
            {busy === "github" ? "Opening GitHub…" : "Continue with GitHub"}
          </button>
        )}
        <form onSubmit={(event) => void send(event)} className="team-form">
          <label htmlFor="signin-email">Email</label>
          <input
            id="signin-email"
            type="email"
            autoComplete="email"
            required
            maxLength={320}
            value={email}
            disabled={sent || !!busy}
            onChange={(event) => setEmail(event.target.value)}
          />
          {sent && (
            <p role="status">Open the new sign-in link in this browser.</p>
          )}
          {error && <p role="alert">{error}</p>}
          {remaining > 0 && !sent && (
            <p role="status">
              Email sign-in · Retry in{" "}
              <span role="timer" style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                {`${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`}
              </span>
              {github && " or continue with GitHub now."}
            </p>
          )}
          {!sent && (
            <button
              className="studio-button studio-button-primary"
              disabled={!!busy || remaining > 0}
              type="submit"
            >
              {busy === "email" ? "Sending…" : "Email sign-in link"}
              <ArrowRight size={18} />
            </button>
          )}
          {sent && (
            <>
              <button
                type="button"
                className="studio-button"
                disabled={!!busy}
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
                disabled={!!busy || remaining > 0}
                onClick={() => {
                  setSent(false);
                  setError(null);
                }}
              >
                <ArrowLeft size={16} />
                {remaining > 0
                  ? `Resend in ${remaining}s`
                  : "Use another email or resend"}
              </button>
            </>
          )}
        </form>
      </section>
      <SubsectionArt kind="directory" />
    </main>
  );
}
