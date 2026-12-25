import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  isTeamMode,
  sessionExpired,
  setTeamCredentials,
  teamApi,
  TeamRequestError,
  type AuthSession,
  type TeamWorkspace,
} from "../api/teamClient";
import { consumeOAuthReturn } from "../api/authNavigation";

const workspaceKey = "daftar_workspace";
const changedKey = "daftar_auth_changed";
function storedWorkspace() {
  try {
    return localStorage.getItem(workspaceKey);
  } catch {
    return null;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Optional preference storage. */
  }
}

interface AuthValue {
  enabled: boolean;
  loading: boolean;
  error: string | null;
  session: AuthSession | null;
  workspace: TeamWorkspace | null;
  refresh: () => Promise<void>;
  signedIn: (session: AuthSession) => void;
  selectWorkspace: (id: string) => void;
  logout: (all?: boolean) => Promise<void>;
}
const AuthContext = createContext<AuthValue | null>(null);
export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({
  children,
  enabled = isTeamMode(),
}: {
  children: React.ReactNode;
  enabled?: boolean;
}) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [selected, setSelected] = useState<string | null>(storedWorkspace);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [connectionLost, setConnectionLost] = useState(false);
  const version = useRef(0);
  const currentWorkspace =
    session?.workspaces?.find((w) => w.id === selected) ||
    session?.workspaces?.[0] ||
    null;

  const apply = useCallback((next: AuthSession) => {
    const desired = storedWorkspace();
    const nextWorkspace =
      next.workspaces?.find((w) => w.id === desired) ||
      next.workspaces?.[0] ||
      null;
    setTeamCredentials(next.csrf_token || null, nextWorkspace?.id || null);
    setSession(next);
    setSelected(nextWorkspace?.id || null);
    setError(null);
    setConnectionLost(false);
    setLoading(false);
  }, []);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const requestVersion = ++version.current;
    try {
      const next = await teamApi.session();
      if (requestVersion !== version.current) return;
      if (next.mode !== "hosted")
        throw new Error(
          "This server is running in local mode. Connect the team API to sign in.",
        );
      apply(next);
    } catch (cause) {
      if (requestVersion !== version.current) return;
      setTeamCredentials(null, null);
      setSession(null);
      setConnectionLost(cause instanceof TypeError ||
        (cause instanceof TeamRequestError && cause.code === "SERVICE_UNAVAILABLE"));
      setError(
        cause instanceof Error ? cause.message : "Couldn’t reach sign-in.",
      );
      setLoading(false);
    }
  }, [enabled, apply]);

  useEffect(() => {
    // Finish the cross-site OAuth navigation before fetching a SameSite=Strict
    // session. The consumed marker permits exactly one first-party navigation.
    if (enabled && consumeOAuthReturn()) {
      window.location.replace(window.location.href);
      return;
    }
    void refresh();
    const expire = () => {
      version.current++;
      setTeamCredentials(null, null);
      setSession(null);
      setLoading(false);
      setError(null);
      setConnectionLost(false);
    };
    const storage = (event: StorageEvent) => {
      if (event.key === changedKey || event.key === workspaceKey)
        void refresh();
    };
    const focus = () => {
      void refresh();
    };
    window.addEventListener("daftar:session-expired", expire);
    window.addEventListener("storage", storage);
    window.addEventListener("focus", focus);
    window.addEventListener("online", focus);
    return () => {
      version.current++;
      window.removeEventListener("daftar:session-expired", expire);
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", focus);
      window.removeEventListener("online", focus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!enabled || !connectionLost) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 5000;
    const schedule = () => {
      timer = setTimeout(async () => {
        await refresh();
        delay = Math.min(delay * 2, 30000);
        if (!stopped) schedule();
      }, delay);
    };
    schedule();
    return () => { stopped = true; clearTimeout(timer); };
  }, [enabled, connectionLost, refresh]);

  useEffect(() => {
    if (!enabled || !session?.user || !session.expires_at) return;
    const expiresIn = new Date(session.expires_at).getTime() - Date.now();
    const timer = window.setTimeout(
      sessionExpired,
      Math.max(0, Math.min(expiresIn, 86_400_000)),
    );
    return () => window.clearTimeout(timer);
  }, [enabled, session?.user?.id, session?.expires_at]);

  const selectWorkspace = (id: string) => {
    if (!session?.workspaces?.some((w) => w.id === id)) return;
    setTeamCredentials(session.csrf_token || null, id);
    remember(workspaceKey, id);
    setSelected(id);
  };
  const signedIn = (next: AuthSession) => {
    version.current++;
    apply(next);
    remember(changedKey, String(Date.now()));
  };
  const logout = async (all = false) => {
    await teamApi.logout(all);
    version.current++;
    setTeamCredentials(null, null);
    setSession(null);
    setConnectionLost(false);
    remember(changedKey, String(Date.now()));
  };

  return (
    <AuthContext.Provider
      value={{
        enabled,
        loading,
        error,
        session,
        workspace: currentWorkspace,
        refresh,
        signedIn,
        selectWorkspace,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
