import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useData, cargoLabel, fmtDate, fmtDateTime, fmtDZD, fmtNum, fmtWeight } from '../../lib/data';
import { Alert, Badge, EmptyState, ErrorBox, Field, Icon, Modal, PageLoader, Pagination, Spinner, StatusBadge, useAsync } from '../../components/ui';
import { PageHead } from '../dashboard/DashLayout';

// Admin UI is bilingual through the same dictionary for navigation; data labels are kept short.
export function AdminLayout() {
  const { t } = useI18n();
  const items = [
    ['/admin', 'chart', t('admin.overview'), true], ['/admin/users', 'users', t('admin.users')], ['/admin/subscriptions', 'card', t('admin.subscriptions')],
    ['/admin/plans', 'doc', t('admin.plans')], ['/admin/payments', 'card', t('admin.payments')], ['/admin/listings', 'box', t('admin.listings')],
    ['/admin/reports', 'flag', t('admin.reports')], ['/admin/content', 'settings', t('admin.content')], ['/admin/activity', 'activity', t('admin.activity')],
  ] as const;
  return (
    <div className="container-x grid gap-6 py-6 lg:grid-cols-[230px_1fr]">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <nav className="card flex gap-1 overflow-x-auto p-2 lg:flex-col">
          {items.map(([to, icon, label, end]) => (
            <NavLink key={to} to={to} end={!!end} className={({ isActive }) => `flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold ${isActive ? 'bg-brand-900 text-white' : 'text-neutral-600 hover:bg-neutral-50'}`}>
              <Icon name={icon} className="size-4" /><span className="whitespace-nowrap">{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <section className="min-w-0"><Outlet /></section>
    </div>
  );
}

function Filters({ children }: { children: React.ReactNode }) {
  return <div className="card mb-4 flex flex-wrap items-end gap-3 p-3">{children}</div>;
}

/** Query-string backed list state: filters + page. */
function useListParams() {
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) || '';
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); if (k !== 'page') p.delete('page'); setParams(p); };
  return { params, get, set, page: Number(get('page') || 1), obj: Object.fromEntries(params.entries()) };
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onChange(v.trim()); }} className="flex gap-2">
      <input className="input w-56" placeholder={t('common.search')} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn-dark !px-3"><Icon name="search" className="size-4" /></button>
    </form>
  );
}

// ═════════ Overview & analytics ═════════
function BarChart({ data, series, labelKey, height = 180, format }: {
  data: any[]; series: { key: string; label: string; color: string }[]; labelKey: string; height?: number; format: (n: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
  return (
    <div>
      {series.length > 1 && (
        <div className="mb-2 flex gap-4 text-xs font-bold text-neutral-600">
          {series.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}
        </div>
      )}
      <div className="relative flex items-end gap-[2px] border-b border-neutral-200" style={{ height }} dir="ltr">
        {data.map((d, i) => (
          <div key={i} className="relative flex h-full flex-1 items-end justify-center gap-[2px]" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            {series.map((s) => (
              <div key={s.key} className="w-full max-w-5 rounded-t-[4px]" style={{ height: `${((Number(d[s.key]) || 0) / max) * 100}%`, minHeight: Number(d[s.key]) ? 2 : 0, background: s.color, opacity: hover === null || hover === i ? 1 : 0.45 }} />
            ))}
            {hover === i && (
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-[11px] text-white shadow">
                <b>{d[labelKey]}</b>{series.map((s) => <div key={s.key}>{series.length > 1 ? `${s.label}: ` : ''}{format(Number(d[s.key]) || 0)}</div>)}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-neutral-400" dir="ltr"><span>{data[0]?.[labelKey]}</span><span>{data[data.length - 1]?.[labelKey]}</span></div>
    </div>
  );
}

export function AdminOverview() {
  const { t, lang } = useI18n();
  const { wName } = useData();
  const { data, error, loading, reload } = useAsync(() => api('/admin/stats'), []);
  if (loading) return <PageLoader />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const s = data.totals;
  const tiles: [string, string, number | string, string?][] = [
    ['users', lang === 'ar' ? 'إجمالي المستخدمين' : 'Utilisateurs', s.users, '/admin/users'],
    ['box', t('role.customer'), s.customers, '/admin/users?role=customer'],
    ['truck', t('role.provider'), s.providers, '/admin/users?role=provider'],
    ['check', lang === 'ar' ? 'اشتراكات نشطة' : 'Abonnés actifs', s.active_subscribers, '/admin/users?sub=active'],
    ['lock', lang === 'ar' ? 'اشتراكات منتهية' : 'Abonnements expirés', s.expired_subscribers, '/admin/users?sub=expired'],
    ['user', lang === 'ar' ? 'بدون اشتراك' : 'Jamais abonnés', s.never_subscribed, '/admin/users?sub=none'],
    ['card', lang === 'ar' ? 'إيرادات الشهر' : 'Revenu du mois', fmtDZD(s.revenue_month, lang), '/admin/payments?status=paid'],
    ['chart', lang === 'ar' ? 'إجمالي الإيرادات' : 'Revenu total', fmtDZD(s.revenue_total, lang), '/admin/payments?status=paid'],
  ];
  const todo: [number, string, string][] = [
    [s.payments_to_review, lang === 'ar' ? 'مدفوعات بانتظار التحقق' : 'Paiements à vérifier', '/admin/payments?status=awaiting_review'],
    [s.cargo_pending, lang === 'ar' ? 'طلبات شحن بانتظار المراجعة' : 'Demandes à modérer', '/admin/listings?kind=cargo&moderation=pending'],
    [s.offers_pending, lang === 'ar' ? 'عروض شاحنات بانتظار المراجعة' : 'Offres à modérer', '/admin/listings?kind=offers&moderation=pending'],
    [s.open_reports, lang === 'ar' ? 'بلاغات مفتوحة' : 'Signalements ouverts', '/admin/reports?status=open'],
  ];
  return (
    <div className="space-y-6">
      <PageHead title={t('admin.overview')} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([icon, label, n, to]) => (
          <Link key={label} to={to || '#'} className="card p-4 hover:ring-brand-300">
            <Icon name={icon} className="mb-2 size-5 text-brand-600" />
            <p className="text-xl font-black">{typeof n === 'number' ? fmtNum(n, lang) : n}</p>
            <p className="text-xs font-semibold text-neutral-500">{label}</p>
          </Link>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {todo.map(([n, label, to]) => (
          <Link key={label} to={to} className={`flex items-center justify-between rounded-2xl p-4 font-bold ring-1 ${n > 0 ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-white text-neutral-500 ring-black/5'}`}>
            <span className="text-sm">{label}</span><span className="text-xl font-black">{n}</span>
          </Link>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 font-black">{lang === 'ar' ? 'الإيرادات المؤكدة (12 شهراً)' : 'Revenus confirmés (12 mois)'}</h2>
          <BarChart data={data.revenue} labelKey="month" series={[{ key: 'amount', label: 'DZD', color: '#0d844c' }]} format={(n) => fmtDZD(n, lang)} />
        </div>
        <div className="card p-5">
          <h2 className="mb-4 font-black">{lang === 'ar' ? 'التسجيلات (30 يوماً)' : 'Inscriptions (30 jours)'}</h2>
          <BarChart data={data.signups} labelKey="day" format={(n) => String(n)}
            series={[{ key: 'customers', label: t('role.customer'), color: '#0d844c' }, { key: 'providers', label: t('role.provider'), color: '#d97706' }]} />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-3 font-black">{lang === 'ar' ? 'نشاط السوق' : 'Activité du marché'}</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[[lang === 'ar' ? 'طلبات شحن نشطة' : 'Demandes actives', s.cargo_active], [lang === 'ar' ? 'عروض نشطة' : 'Offres actives', s.offers_active],
              [lang === 'ar' ? 'توصيلات مكتملة' : 'Livraisons', s.deliveries], [lang === 'ar' ? 'رسائل هذا الأسبوع' : 'Messages (7 j)', s.messages_week],
              [lang === 'ar' ? 'حسابات معلقة' : 'Comptes suspendus', s.suspended]].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-neutral-50 p-3"><dt className="text-xs text-neutral-500">{k}</dt><dd className="text-lg font-black">{fmtNum(v as number, lang)}</dd></div>
            ))}
          </dl>
        </div>
        <div className="card p-5">
          <h2 className="mb-3 font-black">{lang === 'ar' ? 'أكثر المسارات طلباً' : 'Itinéraires les plus demandés'}</h2>
          {data.topRoutes.length ? (
            <table className="table-x"><tbody>{data.topRoutes.map((r: any, i: number) => (
              <tr key={i}><td>{wName(r.from_w)} ← {wName(r.to_w)}</td><td className="text-end font-black">{r.n}</td></tr>
            ))}</tbody></table>
          ) : <p className="text-sm text-neutral-500">—</p>}
        </div>
      </div>
    </div>
  );
}

// ═════════ Users ═════════
export function AdminUsers() {
  const { t, lang } = useI18n();
  const { wName } = useData();
  const L = useListParams();
  const { data, error, loading, reload } = useAsync(() => api(`/admin/users${qs({ ...L.obj, pageSize: 20 })}`), [L.params.toString()]);
  return (
    <div>
      <PageHead title={t('admin.users')} />
      <Filters>
        <SearchBox value={L.get('q')} onChange={(v) => L.set('q', v)} />
        <select className="input w-40" value={L.get('role')} onChange={(e) => L.set('role', e.target.value)}>
          <option value="">{t('common.role')}: {t('any')}</option><option value="customer">{t('role.customer')}</option><option value="provider">{t('role.provider')}</option><option value="admin">{t('role.admin')}</option>
        </select>
        <select className="input w-40" value={L.get('status')} onChange={(e) => L.set('status', e.target.value)}>
          <option value="">{t('common.status')}: {t('any')}</option><option value="active">active</option><option value="suspended">suspended</option>
        </select>
        <select className="input w-44" value={L.get('sub')} onChange={(e) => L.set('sub', e.target.value)}>
          <option value="">{t('admin.subscriptions')}: {t('any')}</option><option value="active">{t('sub.active')}</option><option value="expired">{t('sub.expired')}</option><option value="none">{t('sub.inactive')}</option>
        </select>
      </Filters>
      {loading && !data ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
        <>
          <p className="mb-2 text-sm text-neutral-500">{data.total} {t('market.results')}</p>
          <div className="card overflow-x-auto">
            <table className="table-x">
              <thead><tr><th>{t('common.name')}</th><th>{t('common.role')}</th><th>{t('auth.wilaya')}</th><th>{t('admin.subscriptions')}</th><th>{t('common.status')}</th><th>{t('common.since')}</th></tr></thead>
              <tbody>{data.items.map((u: any) => (
                <tr key={u.id}>
                  <td><Link to={`/admin/users/${u.id}`} className="font-bold hover:text-brand-700">{u.full_name}</Link><p className="text-xs text-neutral-400" dir="ltr">{u.email}</p>{u.is_sample && <span className="chip bg-violet-100 text-violet-700">sample</span>}</td>
                  <td>{t(`role.${u.role}` as any)}</td><td>{wName(u.wilaya_code)}</td>
                  <td>{u.role === 'admin' ? '—' : u.subscribed ? <Badge value="active" label={`${t('sub.until')} ${fmtDate(u.access_until, lang)}`} /> : <Badge value={u.access_until ? 'expired' : 'cancelled'} label={u.access_until ? t('sub.expired') : t('sub.inactive')} />}</td>
                  <td><Badge value={u.status} /></td><td className="whitespace-nowrap">{fmtDate(u.created_at, lang)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} onPage={(p) => L.set('page', String(p))} />
        </>
      )}
    </div>
  );
}

export function AdminUserDetail() {
  const { id } = useParams();
  const { t, lang, err, pick } = useI18n();
  const { wName } = useData();
  const { data, error, loading, reload } = useAsync(() => api(`/admin/users/${id}`), [id]);
  const [modal, setModal] = useState<'suspend' | 'grant' | null>(null);
  const [f, setF] = useState<any>({});
  const [actErr, setActErr] = useState<unknown>(null);
  if (loading) return <PageLoader />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const { user: u, subscriptions, payments } = data;
  const act = async (path: string, body: any) => {
    setActErr(null);
    try { await api(path, { body }); setModal(null); setF({}); reload(); } catch (e) { setActErr(e); }
  };
  return (
    <div className="space-y-5">
      <PageHead title={u.full_name} action={<Link to="/admin/users" className="btn-light">{t('act.back')}</Link>} />
      {!!actErr && <Alert kind="error" onClose={() => setActErr(null)}>{err(actErr)}</Alert>}
      <div className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {[[t('auth.email'), u.email], [t('auth.phone'), u.phone], [t('common.role'), t(`role.${u.role}` as any)], [t('auth.wilaya'), wName(u.wilaya_code)],
          [t('common.since'), fmtDate(u.created_at, lang)], ['Last login', fmtDateTime(u.last_login_at, lang) || '—'],
          [t('auth.company'), u.company_name || u.business_name], [t('settings.license'), u.license_number]].filter(([, v]) => v).map(([k, v]) => (
          <div key={k as string}><p className="text-xs text-neutral-500">{k}</p><p className="font-bold" dir="auto">{v}</p></div>
        ))}
        <div><p className="text-xs text-neutral-500">{t('common.status')}</p><Badge value={u.status} />{u.suspended_reason && <p className="text-xs text-red-600">{u.suspended_reason}</p>}</div>
      </div>
      {u.role !== 'admin' && (
        <div className="flex flex-wrap gap-2">
          {u.status === 'active'
            ? <button className="btn-danger" onClick={() => setModal('suspend')}>{lang === 'ar' ? 'تعليق الحساب' : 'Suspendre'}</button>
            : <button className="btn-primary" onClick={() => act(`/admin/users/${u.user_id}/status`, { status: 'active' })}>{lang === 'ar' ? 'إعادة التفعيل' : 'Réactiver'}</button>}
          <button className="btn-light" onClick={() => setModal('grant')}>{lang === 'ar' ? 'منح اشتراك مجاني' : 'Offrir un abonnement'}</button>
          {u.role === 'provider' && <button className="btn-light" onClick={() => act(`/admin/users/${u.user_id}/verify`, { verified: !u.is_verified })}>
            <Icon name="shield" className="size-4" />{u.is_verified ? (lang === 'ar' ? 'إلغاء التوثيق' : 'Retirer la vérification') : (lang === 'ar' ? 'توثيق الناقل' : 'Vérifier')}</button>}
        </div>
      )}
      <div className="card overflow-x-auto">
        <h2 className="p-4 font-black">{t('sub.history')}</h2>
        <table className="table-x"><thead><tr><th>{t('pay.plan')}</th><th>{t('pay.via')}</th><th>{t('form.availableFrom')}</th><th>{t('form.availableTo')}</th><th>{t('common.status')}</th><th></th></tr></thead>
          <tbody>{subscriptions.map((s: any) => (
            <tr key={s.id}><td>{s.plan_name_ar || '—'}</td><td>{s.source === 'payment' ? t('sub.paid') : `${t('sub.grant')}${s.note ? ` — ${s.note}` : ''}`}</td>
              <td>{fmtDate(s.starts_at, lang)}</td><td>{fmtDate(s.expires_at, lang)}</td><td><Badge value={s.status} /></td>
              <td>{s.status === 'active' && new Date(s.expires_at) > new Date() && <button className="btn-ghost !py-1 text-xs text-red-600" onClick={() => {
                const note = prompt(lang === 'ar' ? 'سبب الإلغاء' : 'Motif'); if (note && note.length >= 3) act(`/admin/subscriptions/${s.id}/cancel`, { note });
              }}>{t('act.cancel')}</button>}</td></tr>
          ))}{!subscriptions.length && <tr><td colSpan={6} className="text-center text-neutral-400">—</td></tr>}</tbody></table>
      </div>
      <div className="card overflow-x-auto">
        <h2 className="p-4 font-black">{t('sub.payments')}</h2>
        <table className="table-x"><thead><tr><th>{t('pay.date')}</th><th>{t('pay.plan')}</th><th>{t('pay.amount')}</th><th>{t('pay.via')}</th><th>{t('pay.status')}</th></tr></thead>
          <tbody>{payments.map((p: any) => (
            <tr key={p.id}><td>{fmtDateTime(p.created_at, lang)}</td><td>{pick(p.plan_snapshot.name_ar, p.plan_snapshot.name_fr)}</td><td className="font-bold">{fmtDZD(p.amount_dzd, lang)}</td>
              <td>{t(`pay.method.${p.method}` as any)}</td><td><StatusBadge ns="pay.status" value={p.status} /></td></tr>
          ))}{!payments.length && <tr><td colSpan={5} className="text-center text-neutral-400">—</td></tr>}</tbody></table>
      </div>
      <Modal open={modal === 'suspend'} title={lang === 'ar' ? 'تعليق الحساب' : 'Suspendre le compte'} onClose={() => setModal(null)}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(`/admin/users/${u.user_id}/status`, { status: 'suspended', reason: f.reason }); }}>
          <Field label={t('report.reason')}><textarea className="input" required minLength={3} maxLength={300} onChange={(e) => setF({ reason: e.target.value })} /></Field>
          <button className="btn-danger">{t('act.confirm')}</button>
        </form>
      </Modal>
      <Modal open={modal === 'grant'} title={lang === 'ar' ? 'منح اشتراك مجاني' : 'Offrir un abonnement'} onClose={() => setModal(null)}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(`/admin/users/${u.user_id}/grant`, { days: Number(f.days), note: f.note }); }}>
          <Alert kind="info">{lang === 'ar' ? 'يُسجّل كمنحة إدارية وليس كعملية دفع.' : 'Enregistré comme geste commercial, pas comme paiement.'}</Alert>
          <Field label={lang === 'ar' ? 'المدة (أيام)' : 'Durée (jours)'}><input type="number" min={1} max={1100} required className="input" onChange={(e) => setF({ ...f, days: e.target.value })} /></Field>
          <Field label={lang === 'ar' ? 'السبب' : 'Motif'}><input className="input" required minLength={3} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          <button className="btn-primary">{t('act.confirm')}</button>
        </form>
      </Modal>
    </div>
  );
}

// ═════════ Subscriptions ═════════
export function AdminSubscriptions() {
  const { t, lang, pick } = useI18n();
  const L = useListParams();
  const { data, error, loading, reload } = useAsync(() => api(`/admin/subscriptions${qs({ ...L.obj, pageSize: 20 })}`), [L.params.toString()]);
  return (
    <div>
      <PageHead title={t('admin.subscriptions')} />
      <Filters>
        <SearchBox value={L.get('q')} onChange={(v) => L.set('q', v)} />
        <div className="inline-flex rounded-xl bg-neutral-100 p-1">
          {[['', t('any')], ['active', t('status.active')], ['upcoming', t('sub.upcoming')], ['expired', t('status.expired')], ['cancelled', t('status.cancelled')]].map(([v, l]) => (
            <button key={v} onClick={() => L.set('state', v)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${L.get('state') === v ? 'bg-white shadow' : 'text-neutral-600'}`}>{l}</button>
          ))}
        </div>
      </Filters>
      {loading && !data ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
        <>
          <div className="card overflow-x-auto">
            <table className="table-x">
              <thead><tr><th>{t('common.name')}</th><th>{t('pay.plan')}</th><th>{t('pay.via')}</th><th>{t('form.availableFrom')}</th><th>{t('form.availableTo')}</th><th>{t('common.status')}</th></tr></thead>
              <tbody>{data.items.map((s: any) => (
                <tr key={s.id}>
                  <td><Link className="font-bold hover:text-brand-700" to={`/admin/users/${s.user_id}`}>{s.full_name}</Link><p className="text-xs text-neutral-400">{t(`role.${s.role}` as any)}</p></td>
                  <td>{pick(s.plan_name_ar, s.plan_name_fr) || '—'}</td><td>{s.source === 'payment' ? t('sub.paid') : t('sub.grant')}</td>
                  <td>{fmtDate(s.starts_at, lang)}</td><td>{fmtDate(s.expires_at, lang)}</td>
                  <td>{s.is_current ? <Badge value="active" label={t('status.active')} /> : <Badge value={s.status === 'cancelled' ? 'cancelled' : new Date(s.starts_at) > new Date() ? 'pending' : 'expired'}
                    label={s.status === 'cancelled' ? t('status.cancelled') : new Date(s.starts_at) > new Date() ? t('sub.upcoming') : t('status.expired')} />}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} onPage={(p) => L.set('page', String(p))} />
        </>
      )}
    </div>
  );
}

// ═════════ Plans ═════════
const EMPTY_PLAN = { code: '', name_ar: '', name_fr: '', description_ar: '', description_fr: '', audience: 'all', price_dzd: '', duration_days: 30, promo_price_dzd: '',
  promo_label_ar: '', promo_label_fr: '', promo_ends_at: '', features_ar: [] as string[], features_fr: [] as string[], is_active: true, is_featured: false, sort_order: 0 };

export function AdminPlans() {
  const { t, lang, err, pick } = useI18n();
  const { data, error, loading, reload } = useAsync(() => api('/admin/plans'), []);
  const [edit, setEdit] = useState<any>(null);
  const [msg, setMsg] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const body = { ...edit, promo_price_dzd: edit.promo_price_dzd || undefined, promo_ends_at: edit.promo_ends_at ? String(edit.promo_ends_at).slice(0, 10) : undefined,
      features_ar: edit.features_ar.filter(Boolean), features_fr: edit.features_fr.filter(Boolean), price_dzd: Number(edit.price_dzd), duration_days: Number(edit.duration_days), sort_order: Number(edit.sort_order) };
    for (const k of ['id', 'created_at', 'updated_at', 'active_subscribers']) delete body[k];
    try { await (edit.id ? api(`/admin/plans/${edit.id}`, { method: 'PUT', body }) : api('/admin/plans', { body })); setEdit(null); reload(); }
    catch (e2) { setMsg(e2); } finally { setBusy(false); }
  };
  const set = (k: string, v: unknown) => setEdit((s: any) => ({ ...s, [k]: v }));
  return (
    <div>
      <PageHead title={t('admin.plans')} action={<button className="btn-primary" onClick={() => setEdit({ ...EMPTY_PLAN })}><Icon name="plus" className="size-4" />{t('act.create')}</button>} />
      <Alert kind="info">{lang === 'ar' ? 'تغيير السعر يطبق على عمليات الدفع الجديدة فقط؛ الاشتراكات الحالية تحتفظ بشروطها.' : 'Un changement de prix ne s’applique qu’aux nouveaux paiements.'}</Alert>
      {loading ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
        <div className="mt-4 card overflow-x-auto">
          <table className="table-x">
            <thead><tr><th>{t('pay.plan')}</th><th>{lang === 'ar' ? 'الفئة' : 'Cible'}</th><th>{t('offer.price')}</th><th>{lang === 'ar' ? 'المدة' : 'Durée'}</th><th>{t('pricing.promo')}</th><th>{lang === 'ar' ? 'مشتركون' : 'Abonnés'}</th><th>{t('common.status')}</th><th></th></tr></thead>
            <tbody>{data.items.map((p: any) => (
              <tr key={p.id}>
                <td><b>{pick(p.name_ar, p.name_fr)}</b><p className="text-xs text-neutral-400" dir="ltr">{p.code}</p></td>
                <td>{p.audience === 'all' ? t('any') : t(`role.${p.audience}` as any)}</td>
                <td className="font-bold">{fmtDZD(p.price_dzd, lang)}</td><td>{p.duration_days} {t('pricing.days')}</td>
                <td>{p.promo_price_dzd ? `${fmtDZD(p.promo_price_dzd, lang)}${p.promo_ends_at ? ` → ${fmtDate(p.promo_ends_at, lang)}` : ''}` : '—'}</td>
                <td>{p.active_subscribers}</td><td><Badge value={p.is_active ? 'active' : 'cancelled'} label={p.is_active ? t('status.active') : '—'} /></td>
                <td><button className="btn-ghost !py-1 text-xs" onClick={() => setEdit({ ...p, promo_price_dzd: p.promo_price_dzd ?? '', promo_ends_at: p.promo_ends_at ? p.promo_ends_at.slice(0, 10) : '' })}>{t('act.edit')}</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {edit && (
        <Modal open wide title={edit.id ? t('act.edit') : t('act.create')} onClose={() => setEdit(null)}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
            <Field label="Code"><input className="input" required pattern="[a-z0-9_-]{2,40}" dir="ltr" value={edit.code} onChange={(e) => set('code', e.target.value)} /></Field>
            <Field label={lang === 'ar' ? 'الفئة' : 'Cible'}><select className="input" value={edit.audience} onChange={(e) => set('audience', e.target.value)}>
              <option value="all">{t('any')}</option><option value="customer">{t('role.customer')}</option><option value="provider">{t('role.provider')}</option></select></Field>
            <Field label="الاسم (AR)"><input className="input" required value={edit.name_ar} onChange={(e) => set('name_ar', e.target.value)} /></Field>
            <Field label="Nom (FR)"><input className="input" required dir="ltr" value={edit.name_fr} onChange={(e) => set('name_fr', e.target.value)} /></Field>
            <Field label="الوصف (AR)"><input className="input" value={edit.description_ar || ''} onChange={(e) => set('description_ar', e.target.value)} /></Field>
            <Field label="Description (FR)"><input className="input" dir="ltr" value={edit.description_fr || ''} onChange={(e) => set('description_fr', e.target.value)} /></Field>
            <Field label={`${t('offer.price')} (DZD)`}><input type="number" min={50} required className="input" value={edit.price_dzd} onChange={(e) => set('price_dzd', e.target.value)} /></Field>
            <Field label={lang === 'ar' ? 'المدة (أيام)' : 'Durée (jours)'}><input type="number" min={1} max={1100} required className="input" value={edit.duration_days} onChange={(e) => set('duration_days', e.target.value)} /></Field>
            <Field label={`${t('pricing.promo')} (DZD)`}><input type="number" min={50} className="input" value={edit.promo_price_dzd} onChange={(e) => set('promo_price_dzd', e.target.value)} /></Field>
            <Field label={`${t('pricing.promo')} ${t('pricing.until')}`}><input type="date" className="input" value={edit.promo_ends_at} onChange={(e) => set('promo_ends_at', e.target.value)} /></Field>
            <Field label="Promo AR"><input className="input" value={edit.promo_label_ar || ''} onChange={(e) => set('promo_label_ar', e.target.value)} /></Field>
            <Field label="Promo FR"><input className="input" dir="ltr" value={edit.promo_label_fr || ''} onChange={(e) => set('promo_label_fr', e.target.value)} /></Field>
            <Field label="المزايا (سطر لكل ميزة)"><textarea className="input" rows={4} value={edit.features_ar.join('\n')} onChange={(e) => set('features_ar', e.target.value.split('\n'))} /></Field>
            <Field label="Avantages (une par ligne)"><textarea className="input" rows={4} dir="ltr" value={edit.features_fr.join('\n')} onChange={(e) => set('features_fr', e.target.value.split('\n'))} /></Field>
            <Field label={lang === 'ar' ? 'الترتيب' : 'Ordre'}><input type="number" min={0} className="input" value={edit.sort_order} onChange={(e) => set('sort_order', e.target.value)} /></Field>
            <div className="flex flex-col justify-end gap-2 text-sm font-bold">
              <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-brand-700" checked={edit.is_active} onChange={(e) => set('is_active', e.target.checked)} />{t('status.active')}</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-brand-700" checked={edit.is_featured} onChange={(e) => set('is_featured', e.target.checked)} />Featured</label>
            </div>
            {!!msg && <div className="sm:col-span-2"><Alert kind="error">{err(msg)}</Alert></div>}
            <div className="sm:col-span-2"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="size-4" />}{t('act.save')}</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ═════════ Payments ═════════
export function AdminPayments() {
  const { t, lang, err, pick } = useI18n();
  const L = useListParams();
  const { data, error, loading, reload } = useAsync(() => api(`/admin/payments${qs({ ...L.obj, pageSize: 20 })}`), [L.params.toString()]);
  const [review, setReview] = useState<any>(null);
  const [note, setNote] = useState('');
  const [actErr, setActErr] = useState<unknown>(null);
  const decide = async (decision: 'confirm' | 'reject') => {
    setActErr(null);
    try { await api(`/admin/payments/${review.id}/${decision}`, { body: { note } }); setReview(null); setNote(''); reload(); } catch (e) { setActErr(e); }
  };
  return (
    <div>
      <PageHead title={t('admin.payments')} />
      <Filters>
        <SearchBox value={L.get('q')} onChange={(v) => L.set('q', v)} />
        <select className="input w-44" value={L.get('status')} onChange={(e) => L.set('status', e.target.value)}>
          <option value="">{t('common.status')}: {t('any')}</option>
          {['pending', 'awaiting_review', 'paid', 'failed', 'cancelled', 'expired', 'rejected'].map((s) => <option key={s} value={s}>{t(`pay.status.${s}` as any)}</option>)}
        </select>
        <select className="input w-44" value={L.get('provider')} onChange={(e) => L.set('provider', e.target.value)}>
          <option value="">{t('pay.via')}: {t('any')}</option><option value="chargily">Chargily (CIB/Edahabia)</option><option value="bank_transfer">{t('pay.method.ccp')}</option>
        </select>
      </Filters>
      {loading && !data ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
        <>
          <p className="mb-2 text-sm text-neutral-500">{data.total} {t('market.results')} · {t('pay.status.paid')}: <b>{fmtDZD(data.paid_sum, lang)}</b></p>
          <div className="card overflow-x-auto">
            <table className="table-x">
              <thead><tr><th>{t('pay.date')}</th><th>{t('common.name')}</th><th>{t('pay.plan')}</th><th>{t('pay.amount')}</th><th>{t('pay.via')}</th><th>Ref</th><th>{t('pay.status')}</th><th></th></tr></thead>
              <tbody>{data.items.map((p: any) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(p.created_at, lang)}</td>
                  <td><Link className="font-bold hover:text-brand-700" to={`/admin/users/${p.user_id}`}>{p.full_name}</Link><p className="text-xs text-neutral-400" dir="ltr">{p.email}</p></td>
                  <td>{pick(p.plan_snapshot.name_ar, p.plan_snapshot.name_fr)}</td><td className="font-bold">{fmtDZD(p.amount_dzd, lang)}</td>
                  <td>{t(`pay.method.${p.method}` as any)}</td><td className="max-w-32 truncate text-xs" dir="ltr">{p.transfer_reference || p.provider_ref || '—'}</td>
                  <td><StatusBadge ns="pay.status" value={p.status} />{p.review_note && <p className="text-[11px] text-neutral-500">{p.review_note}</p>}</td>
                  <td>{p.provider === 'bank_transfer' && ['awaiting_review', 'pending'].includes(p.status) && <button className="btn-primary !py-1 text-xs" onClick={() => setReview(p)}>{lang === 'ar' ? 'مراجعة' : 'Vérifier'}</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} onPage={(p) => L.set('page', String(p))} />
        </>
      )}
      {review && (
        <Modal open wide title={lang === 'ar' ? 'التحقق من التحويل' : 'Vérification du virement'} onClose={() => setReview(null)}>
          <div className="space-y-4">
            <Alert kind="warning">{lang === 'ar' ? 'لا تؤكد إلا بعد التحقق من وصول المبلغ فعلاً في كشف الحساب. الوصل وحده ليس دليلاً كافياً.' : 'Ne confirmez qu’après avoir vérifié la réception des fonds sur le relevé de compte. Le reçu seul ne suffit pas.'}</Alert>
            <p><b>{review.full_name}</b> · {fmtDZD(review.amount_dzd, lang)} · Ref: <span dir="ltr">{review.transfer_reference || '—'}</span></p>
            {review.has_receipt ? <img src={`/api/payments/${review.id}/receipt`} alt="receipt" className="max-h-96 rounded-xl ring-1 ring-black/10" /> : <Alert>{lang === 'ar' ? 'لم يُرفع وصل بعد' : 'Aucun reçu envoyé'}</Alert>}
            <Field label={lang === 'ar' ? 'ملاحظة التحقق (إلزامية)' : 'Note de vérification (obligatoire)'}><input className="input" required minLength={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            {!!actErr && <Alert kind="error">{err(actErr)}</Alert>}
            <div className="flex gap-2">
              <button className="btn-primary" disabled={note.length < 3 || review.status !== 'awaiting_review'} onClick={() => decide('confirm')}>{lang === 'ar' ? 'تأكيد استلام المبلغ وتفعيل الاشتراك' : 'Confirmer et activer'}</button>
              <button className="btn-danger" disabled={note.length < 3} onClick={() => decide('reject')}>{lang === 'ar' ? 'رفض' : 'Refuser'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ═════════ Listings moderation ═════════
export function AdminListings() {
  const { t, lang, err } = useI18n();
  const { wName } = useData();
  const L = useListParams();
  const kind = L.get('kind') || 'cargo';
  const { data, error, loading, reload } = useAsync(() => api(`/admin/listings/${kind}${qs({ ...L.obj, kind: undefined, pageSize: 20 })}`), [L.params.toString()]);
  const [actErr, setActErr] = useState<unknown>(null);
  const moderate = async (id: string, decision: 'approved' | 'rejected') => {
    let note: string | null = '';
    if (decision === 'rejected') { note = prompt(lang === 'ar' ? 'سبب الرفض' : 'Motif du refus'); if (!note) return; }
    try { await api(`/admin/listings/${kind}/${id}/moderate`, { body: { decision, note: note || undefined } }); reload(); } catch (e) { setActErr(e); }
  };
  return (
    <div>
      <PageHead title={t('admin.listings')} />
      <Filters>
        <div className="inline-flex rounded-xl bg-neutral-100 p-1">
          {[['cargo', t('nav.cargo')], ['offers', t('nav.trucks')]].map(([v, l]) => (
            <button key={v} onClick={() => L.set('kind', v)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${kind === v ? 'bg-white shadow' : 'text-neutral-600'}`}>{l}</button>
          ))}
        </div>
        <SearchBox value={L.get('q')} onChange={(v) => L.set('q', v)} />
        <select className="input w-40" value={L.get('moderation')} onChange={(e) => L.set('moderation', e.target.value)}>
          <option value="">{t('any')}</option>{['pending', 'approved', 'rejected'].map((m) => <option key={m} value={m}>{t(`mod.${m}` as any)}</option>)}
        </select>
      </Filters>
      {!!actErr && <div className="mb-3"><Alert kind="error" onClose={() => setActErr(null)}>{err(actErr)}</Alert></div>}
      {loading && !data ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? <EmptyState title={t('market.empty')} /> : (
        <>
          <div className="space-y-3">
            {data.items.map((x: any) => (
              <article key={x.id} className="card flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap gap-2"><StatusBadge ns="mod" value={x.moderation} /><StatusBadge ns="status" value={x.status} />{x.cargo_type && <span className="text-xs text-neutral-400">{cargoLabel(x.cargo_type, lang)}</span>}</div>
                  <Link to={`/${kind === 'cargo' ? 'cargo' : 'trucks'}/${x.id}`} className="block font-black hover:text-brand-700">{x.title}</Link>
                  <p className="text-sm text-neutral-600">{wName(x.from_w)} ← {x.to_w ? wName(x.to_w) : t('anywhere')} · {fmtWeight(x.weight_kg, lang)} · {fmtDate(x.date, lang)}</p>
                  <p className="text-xs text-neutral-500"><Link className="hover:text-brand-700" to={`/admin/users/${x.owner_id}`}>{x.owner_name}</Link> · {fmtDateTime(x.created_at, lang)}</p>
                  {x.description && <p className="line-clamp-2 text-xs text-neutral-500">{x.description}</p>}
                  {x.moderation_note && <p className="text-xs font-bold text-red-600">{x.moderation_note}</p>}
                </div>
                <div className="flex gap-2">
                  {x.moderation !== 'approved' && <button className="btn-primary !py-1.5" onClick={() => moderate(x.id, 'approved')}><Icon name="check" className="size-4" />{t('mod.approved')}</button>}
                  {x.moderation !== 'rejected' && <button className="btn-light !py-1.5 text-red-600" onClick={() => moderate(x.id, 'rejected')}><Icon name="x" className="size-4" />{t('mod.rejected')}</button>}
                </div>
              </article>
            ))}
          </div>
          <Pagination page={data.page} pages={data.pages} onPage={(p) => L.set('page', String(p))} />
        </>
      )}
    </div>
  );
}

// ═════════ Reports ═════════
export function AdminReports() {
  const { t, lang, err } = useI18n();
  const L = useListParams();
  const { data, error, loading, reload } = useAsync(() => api(`/admin/reports${qs({ ...L.obj, pageSize: 20 })}`), [L.params.toString()]);
  const [actErr, setActErr] = useState<unknown>(null);
  const update = async (id: string, status: string) => {
    const admin_note = status === 'in_review' ? undefined : prompt(lang === 'ar' ? 'ملاحظة للمبلّغ' : 'Note pour le signaleur') || undefined;
    try { await api(`/admin/reports/${id}`, { body: { status, admin_note } }); reload(); } catch (e) { setActErr(e); }
  };
  const targetLink = (r: any) => ({ user: `/admin/users/${r.target_id}`, cargo_request: `/cargo/${r.target_id}`, truck_offer: `/trucks/${r.target_id}`, message: '#' } as any)[r.target_type];
  return (
    <div>
      <PageHead title={t('admin.reports')} />
      <Filters>
        <div className="inline-flex rounded-xl bg-neutral-100 p-1">
          {['', 'open', 'in_review', 'resolved', 'dismissed'].map((v) => (
            <button key={v} onClick={() => L.set('status', v)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${L.get('status') === v ? 'bg-white shadow' : 'text-neutral-600'}`}>{v || t('any')}</button>
          ))}
        </div>
      </Filters>
      {!!actErr && <div className="mb-3"><Alert kind="error" onClose={() => setActErr(null)}>{err(actErr)}</Alert></div>}
      {loading && !data ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? <EmptyState icon="flag" title="—" /> : (
        <>
          <div className="space-y-3">{data.items.map((r: any) => (
            <article key={r.id} className="card space-y-2 p-4">
              <div className="flex flex-wrap items-center gap-2"><Badge value={r.status} /><span className="chip bg-neutral-100">{r.target_type}</span><span className="text-xs text-neutral-400">{fmtDateTime(r.created_at, lang)}</span></div>
              <p className="font-black">{r.reason}</p>
              {r.details && <p className="whitespace-pre-line text-sm text-neutral-600">{r.details}</p>}
              <p className="text-xs text-neutral-500">{r.reporter_name} ({r.reporter_email}) · <Link className="font-bold text-brand-700" to={targetLink(r)}>{t('act.view')}</Link></p>
              {r.admin_note && <p className="text-xs font-bold text-brand-700">{r.admin_note}</p>}
              <div className="flex flex-wrap gap-2">
                {r.status === 'open' && <button className="btn-light !py-1" onClick={() => update(r.id, 'in_review')}>in_review</button>}
                {['open', 'in_review'].includes(r.status) && <button className="btn-primary !py-1" onClick={() => update(r.id, 'resolved')}>resolved</button>}
                {['open', 'in_review'].includes(r.status) && <button className="btn-ghost !py-1" onClick={() => update(r.id, 'dismissed')}>dismissed</button>}
              </div>
            </article>
          ))}</div>
          <Pagination page={data.page} pages={data.pages} onPage={(p) => L.set('page', String(p))} />
        </>
      )}
    </div>
  );
}

// ═════════ Content & settings ═════════
export function AdminContent() {
  const { t, lang, err } = useI18n();
  const content = useAsync(() => api('/admin/content'), []);
  const settings = useAsync(() => api('/admin/settings'), []);
  const [s, setS] = useState<any>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  useEffect(() => { if (settings.data) setS(settings.data.items); }, [settings.data]);
  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    try {
      await api('/admin/settings', { method: 'PUT', body: {
        auto_approve_listings: !!s.auto_approve_listings, public_preview_enabled: !!s.public_preview_enabled,
        expiry_reminder_days: Number(s.expiry_reminder_days), bank_transfer: s.bank_transfer,
      } });
      setMsg({ kind: 'success', text: t('form.saved') });
    } catch (e2) { setMsg({ kind: 'error', text: err(e2) }); }
  };
  const bt = s?.bank_transfer || {};
  const setBt = (k: string, v: unknown) => setS((x: any) => ({ ...x, bank_transfer: { ...x.bank_transfer, [k]: v } }));
  return (
    <div className="space-y-6">
      <PageHead title={t('admin.content')} />
      {!s ? <PageLoader /> : (
        <form className="card space-y-4 p-5" onSubmit={saveSettings}>
          <h2 className="font-black">{lang === 'ar' ? 'سياسات الوصول والدفع' : 'Accès et paiement'}</h2>
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" className="size-4 accent-brand-700" checked={!!s.public_preview_enabled} onChange={(e) => setS({ ...s, public_preview_enabled: e.target.checked })} />
            {lang === 'ar' ? 'معاينة عامة محدودة للسوق (المسار والتاريخ فقط) لغير المشتركين' : 'Aperçu public limité du marché pour les non-abonnés'}</label>
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" className="size-4 accent-brand-700" checked={!!s.auto_approve_listings} onChange={(e) => setS({ ...s, auto_approve_listings: e.target.checked })} />
            {lang === 'ar' ? 'قبول الإعلانات تلقائياً دون مراجعة' : 'Valider automatiquement les annonces'}</label>
          <Field label={lang === 'ar' ? 'تذكير قبل انتهاء الاشتراك (أيام)' : 'Rappel avant expiration (jours)'}><input type="number" min={0} max={30} className="input w-32" value={s.expiry_reminder_days} onChange={(e) => setS({ ...s, expiry_reminder_days: e.target.value })} /></Field>
          <fieldset className="space-y-3 rounded-xl border border-neutral-200 p-4">
            <legend className="px-1 text-sm font-black">{t('pay.method.ccp')}</legend>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" className="size-4 accent-brand-700" checked={!!bt.enabled} onChange={(e) => setBt('enabled', e.target.checked)} />{t('status.active')}</label>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t('pay.holder')}><input className="input" value={bt.account_holder || ''} onChange={(e) => setBt('account_holder', e.target.value)} /></Field>
              <Field label={t('pay.ccp')}><input className="input" dir="ltr" value={bt.ccp_account || ''} onChange={(e) => setBt('ccp_account', e.target.value)} /></Field>
              <Field label={t('pay.rip')}><input className="input" dir="ltr" value={bt.rip || ''} onChange={(e) => setBt('rip', e.target.value)} /></Field>
              <Field label="Instructions AR" className="sm:col-span-3"><textarea className="input" rows={2} value={bt.instructions_ar || ''} onChange={(e) => setBt('instructions_ar', e.target.value)} /></Field>
              <Field label="Instructions FR" className="sm:col-span-3"><textarea className="input" rows={2} dir="ltr" value={bt.instructions_fr || ''} onChange={(e) => setBt('instructions_fr', e.target.value)} /></Field>
            </div>
          </fieldset>
          <p className="text-xs text-neutral-500">{lang === 'ar' ? 'بوابة CIB/الذهبية (Chargily) تُفعّل عبر مفاتيح الخادم (CHARGILY_SECRET_KEY) وليس من هنا.' : 'La passerelle CIB/Edahabia (Chargily) s’active via les clés serveur (CHARGILY_SECRET_KEY).'}</p>
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <button className="btn-primary">{t('act.save')}</button>
        </form>
      )}
      <div className="card space-y-4 p-5">
        <h2 className="font-black">{lang === 'ar' ? 'محتوى الموقع' : 'Contenu du site'}</h2>
        {content.loading ? <PageLoader /> : content.error ? <ErrorBox error={content.error} /> : content.data.items.map((c: any) => <ContentRow key={c.key} c={c} />)}
      </div>
    </div>
  );
}

function ContentRow({ c }: { c: any }) {
  const { t, err } = useI18n();
  const [v, setV] = useState({ value_ar: c.value_ar, value_fr: c.value_fr });
  const [state, setState] = useState<string | null>(null);
  return (
    <form className="grid gap-2 border-t border-neutral-100 pt-3 sm:grid-cols-[160px_1fr_1fr_auto]" onSubmit={async (e) => {
      e.preventDefault();
      try { await api(`/admin/content/${c.key}`, { method: 'PUT', body: v }); setState(t('form.saved')); } catch (e2) { setState(err(e2)); }
    }}>
      <code className="self-center text-xs font-bold text-neutral-600" dir="ltr">{c.key}</code>
      <textarea className="input" rows={2} value={v.value_ar} onChange={(e) => setV({ ...v, value_ar: e.target.value })} />
      <textarea className="input" rows={2} dir="ltr" value={v.value_fr} onChange={(e) => setV({ ...v, value_fr: e.target.value })} />
      <div className="flex flex-col justify-center gap-1"><button className="btn-dark !py-1.5">{t('act.save')}</button>{state && <span className="text-[11px] text-neutral-500">{state}</span>}</div>
    </form>
  );
}

// ═════════ Activity ═════════
export function AdminActivity() {
  const { t, lang } = useI18n();
  const L = useListParams();
  const { data, error, loading, reload } = useAsync(() => api(`/admin/activity${qs({ ...L.obj, pageSize: 30 })}`), [L.params.toString()]);
  return (
    <div>
      <PageHead title={t('admin.activity')} />
      <Filters>
        <select className="input w-56" value={L.get('action')} onChange={(e) => L.set('action', e.target.value)}>
          <option value="">{t('any')}</option>
          {['user.', 'payment.', 'subscription.', 'cargo.', 'offer.', 'listing.', 'report.', 'plan.', 'settings.', 'content.'].map((a) => <option key={a} value={a}>{a}*</option>)}
        </select>
      </Filters>
      {loading && !data ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
        <>
          <div className="card overflow-x-auto">
            <table className="table-x">
              <thead><tr><th>{t('pay.date')}</th><th>Action</th><th>{t('common.name')}</th><th>Entity</th><th>Details</th></tr></thead>
              <tbody>{data.items.map((a: any) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(a.created_at, lang)}</td><td><code className="text-xs" dir="ltr">{a.action}</code></td>
                  <td>{a.actor_name || '—'}{a.actor_role && <span className="text-xs text-neutral-400"> · {t(`role.${a.actor_role}` as any)}</span>}</td>
                  <td className="text-xs" dir="ltr">{a.entity_type}</td>
                  <td className="max-w-64 truncate text-xs text-neutral-500" dir="ltr">{a.details ? JSON.stringify(a.details) : ''}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} onPage={(p) => L.set('page', String(p))} />
        </>
      )}
    </div>
  );
}
