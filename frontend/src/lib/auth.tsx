import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { useI18n } from './i18n';

export type User = {
  id: string; email: string; phone: string | null; role: 'customer' | 'provider' | 'admin'; status: string;
  full_name: string; wilaya_code: number | null; language: 'ar' | 'fr'; avatar_path: string | null; created_at: string;
};
export type Subscription = {
  id: string; source: string; starts_at: string; expires_at: string; access_ends_at: string | null;
  plan_name_ar: string | null; plan_name_fr: string | null;
} | null;
type Session = { user: User | null; subscription: Subscription; hasAccess: boolean };

type Ctx = Session & {
  loading: boolean;
  refresh: () => Promise<Session>;
  setSession: (s: Session) => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<Ctx>(null as unknown as Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useI18n();
  const [session, setSessionState] = useState<Session>({ user: null, subscription: null, hasAccess: false });
  const [loading, setLoading] = useState(true);

  const setSession = useCallback((s: Session) => {
    setSessionState(s);
  }, []);

  const refresh = useCallback(async () => {
    const s = await api<Session>('/auth/me').catch(() => ({ user: null, subscription: null, hasAccess: false }));
    setSessionState(s);
    return s;
  }, []);

  useEffect(() => {
    refresh().then((s) => {
      if (s.user?.language) {
        try { if (!localStorage.getItem('th_lang')) setLang(s.user.language); } catch { /* ignore */ }
      }
    }).finally(() => setLoading(false));
    // A 402 anywhere means the server considers the subscription gone: resync.
    const on = () => { refresh(); };
    window.addEventListener('th:subscription-required', on);
    return () => window.removeEventListener('th:subscription-required', on);
  }, [refresh, setLang]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setSessionState({ user: null, subscription: null, hasAccess: false });
  }, []);

  return <AuthContext.Provider value={{ ...session, loading, refresh, setSession, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function dashboardHome(role?: string) {
  return role === 'admin' ? '/admin' : '/dashboard';
}
