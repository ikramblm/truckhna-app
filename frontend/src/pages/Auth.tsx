import { useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth, dashboardHome } from '../lib/auth';
import { Alert, Icon, Logo, PageLoader, Spinner, WilayaSelect } from '../components/ui';

function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-brand-950 lg:block">
        <img src="https://images.unsplash.com/photo-1592838064575-70ed626d3a0e?auto=format&fit=crop&w=1400&q=70" alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <Logo light />
          <p className="mt-4 max-w-md text-lg leading-8 font-semibold text-brand-100">{t('hero.subtitle')}</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <h1 className="mb-6 text-2xl font-black text-ink">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}

export function Login() {
  const { t, err } = useI18n();
  const { user, setSession } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as any;
  const [f, setF] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (user) return <Navigate to={dashboardHome(user.role)} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const s = await api('/auth/login', { body: f });
      setSession(s);
      const back = loc.state?.from;
      nav(back || (s.user.role === 'admin' ? '/admin' : s.hasAccess ? '/dashboard' : '/subscribe'), { replace: true });
    } catch (e2) { setError(e2); } finally { setBusy(false); }
  };

  return (
    <AuthShell title={t('auth.loginTitle')}>
      <form className="space-y-4" onSubmit={submit}>
        <label className="block"><span className="label">{t('auth.email')}</span>
          <input type="email" className="input" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" /></label>
        <label className="block"><span className="label">{t('auth.password')}</span>
          <input type="password" className="input" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} dir="ltr" /></label>
        {!!error && <Alert kind="error">{err(error)}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner className="size-4" />}{t('nav.login')}</button>
        <p className="text-center text-sm text-neutral-600">{t('auth.noAccount')} <Link to="/register" className="font-bold text-brand-700">{t('nav.register')}</Link></p>
      </form>
    </AuthShell>
  );
}

export function Register() {
  const { t, err, lang } = useI18n();
  const { user, setSession } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState<any>({ role: 'customer', email: '', phone: '', password: '', full_name: '', wilaya_code: '', company_name: '', business_name: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<any>(null);
  if (user) return <Navigate to={dashboardHome(user.role)} replace />;
  const set = (k: string, v: unknown) => setF((s: any) => ({ ...s, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const s = await api('/auth/register', { body: { ...f, language: lang } });
      setSession(s);
      nav('/subscribe', { replace: true });
    } catch (e2) { setError(e2); } finally { setBusy(false); }
  };

  return (
    <AuthShell title={t('auth.registerTitle')}>
      <form className="space-y-4" onSubmit={submit}>
        <fieldset>
          <legend className="label">{t('auth.iam')}</legend>
          <div className="grid grid-cols-2 gap-3">
            {(['customer', 'provider'] as const).map((r) => (
              <label key={r} className={`cursor-pointer rounded-xl border-2 p-3 ${f.role === r ? 'border-brand-600 bg-brand-50' : 'border-neutral-200 bg-white'}`}>
                <input type="radio" name="role" className="sr-only" checked={f.role === r} onChange={() => set('role', r)} />
                <Icon name={r === 'customer' ? 'box' : 'truck'} className="mb-1 size-6 text-brand-700" />
                <p className="text-sm font-black">{t(`auth.${r}`)}</p>
                <p className="text-xs text-neutral-500">{t(`auth.${r}D` as any)}</p>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block"><span className="label">{t('auth.fullName')}</span>
          <input className="input" required minLength={2} maxLength={120} value={f.full_name} onChange={(e) => set('full_name', e.target.value)} /></label>
        {f.role === 'customer'
          ? <label className="block"><span className="label">{t('auth.company')}</span><input className="input" maxLength={160} value={f.company_name} onChange={(e) => set('company_name', e.target.value)} /></label>
          : <label className="block"><span className="label">{t('auth.business')}</span><input className="input" maxLength={160} value={f.business_name} onChange={(e) => set('business_name', e.target.value)} /></label>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">{t('auth.phone')}</span>
            <input className="input" required inputMode="tel" pattern="0[5-7][0-9]{8}" placeholder="0550123456" value={f.phone} onChange={(e) => set('phone', e.target.value.trim())} dir="ltr" /></label>
          <label className="block"><span className="label">{t('auth.wilaya')}</span>
            <WilayaSelect required value={f.wilaya_code} onChange={(v) => set('wilaya_code', v)} /></label>
        </div>
        <label className="block"><span className="label">{t('auth.email')}</span>
          <input type="email" className="input" autoComplete="email" required value={f.email} onChange={(e) => set('email', e.target.value)} dir="ltr" /></label>
        <label className="block"><span className="label">{t('auth.password')}</span>
          <input type="password" className="input" autoComplete="new-password" required minLength={8} value={f.password} onChange={(e) => set('password', e.target.value)} dir="ltr" />
          <span className="mt-1 block text-xs text-neutral-500">{t('auth.passwordHint')}</span></label>
        <Alert kind="info">{t('auth.paidNotice')}</Alert>
        {error && <Alert kind="error">{err(error)}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner className="size-4" />}{t('nav.register')}</button>
        <p className="text-center text-sm text-neutral-600">{t('auth.haveAccount')} <Link to="/login" className="font-bold text-brand-700">{t('nav.login')}</Link></p>
      </form>
    </AuthShell>
  );
}

/** Route guard: signed in (optionally with a given role). */
export function RequireAuth({ children, role }: { children: ReactNode; role?: string | string[] }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  const roles = role ? (Array.isArray(role) ? role : [role]) : null;
  if (roles && !roles.includes(user.role)) return <Navigate to={dashboardHome(user.role)} replace />;
  return <>{children}</>;
}

/** UI paywall. The API enforces the same rule server-side (HTTP 402); this only explains it. */
export function Paywall() {
  const { t } = useI18n();
  return (
    <div className="card mx-auto max-w-xl p-8 text-center">
      <span className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-amber-100 text-amber-700"><Icon name="lock" className="size-7" /></span>
      <h2 className="text-xl font-black">{t('sub.required')}</h2>
      <p className="mt-2 text-neutral-600">{t('sub.requiredD')}</p>
      <Link to="/subscribe" className="btn-primary mt-6">{t('sub.subscribe')}</Link>
    </div>
  );
}

export function RequireSub({ children }: { children: ReactNode }) {
  const { hasAccess, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!hasAccess) return <div className="py-6"><Paywall /></div>;
  return <>{children}</>;
}
