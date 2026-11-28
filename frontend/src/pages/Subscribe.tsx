import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtDZD } from '../lib/data';
import { Alert, ErrorBox, Icon, PageLoader, Spinner, StatusBadge, useAsync } from '../components/ui';

export function PlanCards({ role, selected, onChoose }: { role?: string; selected?: string; onChoose: (p: any) => void }) {
  const { t, lang, pick } = useI18n();
  const { data, error, loading } = useAsync(() => api(`/public/plans${role && role !== 'admin' ? `?role=${role}` : ''}`), [role]);
  if (loading) return <PageLoader />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {data.items.map((p: any) => {
        const promo = p.effective_price_dzd < p.price_dzd;
        const isSel = selected === p.id;
        return (
          <div key={p.id} className={`card relative flex flex-col p-6 ${p.is_featured ? 'ring-2 ring-brand-500' : ''} ${isSel ? '!ring-2 !ring-brand-700 bg-brand-50/40' : ''}`}>
            {promo && <span className="chip absolute -top-3 start-6 bg-amber-500 text-white">{pick(p.promo_label_ar, p.promo_label_fr) || t('pricing.promo')}</span>}
            <h3 className="text-lg font-black text-ink">{pick(p.name_ar, p.name_fr)}</h3>
            <p className="mt-1 text-sm text-neutral-500">{pick(p.description_ar, p.description_fr)}</p>
            <div className="mt-5 flex items-baseline gap-2">
              <span className="text-4xl font-black text-brand-800">{fmtDZD(p.effective_price_dzd, lang)}</span>
              {promo && <span className="text-sm font-bold text-neutral-400 line-through">{fmtDZD(p.price_dzd, lang)}</span>}
            </div>
            <p className="mt-1 text-sm font-semibold text-neutral-500">{p.duration_days} {t('pricing.days')}
              {promo && p.promo_ends_at && <> · {t('pricing.promo')} {t('pricing.until')} {fmtDate(p.promo_ends_at, lang)}</>}</p>
            <ul className="mt-5 flex-1 space-y-2 text-sm">
              {(lang === 'ar' ? p.features_ar : p.features_fr).map((f: string) => (
                <li key={f} className="flex items-start gap-2"><Icon name="check" className="mt-0.5 size-4 shrink-0 text-brand-600" />{f}</li>
              ))}
            </ul>
            <button className={`mt-6 ${isSel ? 'btn-dark' : 'btn-primary'}`} onClick={() => onChoose(p)}>{t('pricing.choose')}</button>
          </div>
        );
      })}
    </div>
  );
}

export default function Subscribe() {
  const { t, lang, err, pick } = useI18n();
  const { user, subscription, hasAccess } = useAuth();
  const nav = useNavigate();
  const [plan, setPlan] = useState<any>(null);
  const [methods, setMethods] = useState<any[] | null>(null);
  const [method, setMethod] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!user) return;
    api('/payments/methods').then((r) => { setMethods(r.methods); if (r.methods[0]) setMethod(`${r.methods[0].provider}:${r.methods[0].method}`); }).catch(setError);
  }, [user]);

  if (!user) {
    return (
      <div className="container-x py-12">
        <h1 className="mb-2 text-3xl font-black">{t('pricing.title')}</h1>
        <p className="mb-8 text-neutral-500">{t('auth.paidNotice')}</p>
        <PlanCards onChoose={() => nav('/register')} />
      </div>
    );
  }
  if (user.role === 'admin') return <div className="container-x py-12"><Alert>Admin</Alert></div>;

  const pay = async () => {
    if (!plan || !method) return;
    setBusy(true); setError(null);
    const [provider, m] = method.split(':');
    try {
      const r = await api('/payments/checkout', { body: { plan_id: plan.id, provider, method: m } });
      if (r.redirect_url) { window.location.assign(r.redirect_url); return; }
      nav(`/payment/${r.payment.id}`);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <div className="container-x space-y-8 py-10">
      <div>
        <h1 className="text-3xl font-black text-ink">{hasAccess ? t('sub.renew') : t('sub.title')}</h1>
        <p className="mt-1 text-neutral-500">{t('sub.subtitle')}</p>
      </div>
      {hasAccess && subscription && (
        <Alert kind="success">{t('sub.active')} — {t('sub.until')} {fmtDate(subscription.access_ends_at || subscription.expires_at, lang)}. {t('sub.renewNote')}</Alert>
      )}
      <PlanCards role={user.role} selected={plan?.id} onChoose={(p) => { setPlan(p); setTimeout(() => document.getElementById('pay')?.scrollIntoView({ behavior: 'smooth' }), 50); }} />
      {plan && (
        <section id="pay" className="card scroll-mt-24 space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-black">{t('sub.method')}</h2>
            <p className="font-bold">{pick(plan.name_ar, plan.name_fr)} · <span className="text-brand-700">{fmtDZD(plan.effective_price_dzd, lang)}</span></p>
          </div>
          {methods === null ? <PageLoader /> : methods.length === 0 ? <Alert kind="warning">{t('sub.noMethods')}</Alert> : (
            <div className="grid gap-3 sm:grid-cols-3">
              {methods.map((m) => {
                const key = `${m.provider}:${m.method}`;
                return (
                  <label key={key} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-4 ${method === key ? 'border-brand-600 bg-brand-50' : 'border-neutral-200'}`}>
                    <input type="radio" name="method" className="accent-brand-700" checked={method === key} onChange={() => setMethod(key)} />
                    <Icon name="card" />
                    <span className="font-bold">{t(`pay.method.${m.method}` as any)}</span>
                  </label>
                );
              })}
            </div>
          )}
          {!!error && <Alert kind="error">{err(error)}</Alert>}
          <button className="btn-primary w-full sm:w-auto" disabled={busy || !method || !methods?.length} onClick={pay}>
            {busy ? <Spinner className="size-4" /> : <Icon name="lock" className="size-4" />} {t('sub.pay')}
          </button>
        </section>
      )}
    </div>
  );
}

/** Bank/CCP transfer instructions + receipt upload, or status of any payment. */
export function PaymentPage() {
  const { id } = useParams();
  const { t, lang, err, pick } = useI18n();
  const { refresh } = useAuth();
  const { data, error, loading, reload } = useAsync(() => Promise.all([api(`/payments/${id}`), api('/payments/methods')]), [id]);
  const [file, setFile] = useState<File | null>(null);
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  if (loading) return <PageLoader />;
  if (error) return <div className="container-x py-10"><ErrorBox error={error} onRetry={reload} /></div>;
  const [{ payment: p }, { methods }] = data as any;
  const bank = methods.find((m: any) => m.provider === 'bank_transfer')?.instructions;

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setMsg(null);
    const fd = new FormData();
    fd.append('receipt', file);
    if (ref) fd.append('transfer_reference', ref);
    try { await api(`/payments/${id}/receipt`, { form: fd }); setMsg({ kind: 'success', text: t('pay.awaiting') }); reload(); refresh(); }
    catch (e2) { setMsg({ kind: 'error', text: err(e2) }); } finally { setBusy(false); }
  };

  return (
    <div className="container-x max-w-2xl space-y-6 py-10">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-black">{p.provider === 'bank_transfer' ? t('pay.transferTitle') : t('pay.returnTitle')}</h1>
        <StatusBadge ns="pay.status" value={p.status} />
      </div>
      <div className="card grid gap-3 p-5 text-sm sm:grid-cols-3">
        <div><p className="text-neutral-500">{t('pay.plan')}</p><p className="font-bold">{pick(p.plan_snapshot.name_ar, p.plan_snapshot.name_fr)}</p></div>
        <div><p className="text-neutral-500">{t('pay.amount')}</p><p className="font-black text-brand-700">{fmtDZD(p.amount_dzd, lang)}</p></div>
        <div><p className="text-neutral-500">{t('pay.date')}</p><p className="font-bold">{fmtDate(p.created_at, lang)}</p></div>
      </div>
      {p.status === 'paid' && <Alert kind="success">{t('pay.success')} <Link className="underline" to="/dashboard">{t('pay.goDashboard')}</Link></Alert>}
      {p.status === 'awaiting_review' && <Alert kind="info">{t('pay.awaiting')}</Alert>}
      {p.status === 'rejected' && <Alert kind="error">{t('pay.status.rejected')}{p.review_note && ` — ${p.review_note}`}</Alert>}
      {p.provider === 'bank_transfer' && ['pending', 'awaiting_review'].includes(p.status) && (
        <>
          <div className="card space-y-3 p-5">
            <p className="text-sm text-neutral-600">{t('pay.transferD')}</p>
            {bank ? (
              <dl className="grid gap-2 rounded-xl bg-neutral-50 p-4 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-neutral-500">{t('pay.holder')}</dt><dd className="font-bold">{bank.account_holder}</dd></div>
                {bank.ccp_account && <div className="flex justify-between gap-3"><dt className="text-neutral-500">{t('pay.ccp')}</dt><dd className="font-bold" dir="ltr">{bank.ccp_account}</dd></div>}
                {bank.rip && <div className="flex justify-between gap-3"><dt className="text-neutral-500">{t('pay.rip')}</dt><dd className="font-bold" dir="ltr">{bank.rip}</dd></div>}
                <div className="flex justify-between gap-3"><dt className="text-neutral-500">{t('pay.amount')}</dt><dd className="font-black text-brand-700">{fmtDZD(p.amount_dzd, lang)}</dd></div>
                {pick(bank.instructions_ar, bank.instructions_fr) && <p className="border-t border-neutral-200 pt-2 text-neutral-600">{pick(bank.instructions_ar, bank.instructions_fr)}</p>}
              </dl>
            ) : <Alert kind="warning">{t('sub.noMethods')}</Alert>}
          </div>
          <form className="card space-y-4 p-5" onSubmit={upload}>
            <label className="block"><span className="label">{t('pay.receipt')}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" required className="input" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
            <label className="block"><span className="label">{t('pay.reference')}</span>
              <input className="input" maxLength={80} value={ref} onChange={(e) => setRef(e.target.value)} /></label>
            {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
            <button className="btn-primary" disabled={busy || !file}>{busy ? <Spinner className="size-4" /> : <Icon name="upload" className="size-4" />}{t('pay.upload')}</button>
          </form>
        </>
      )}
      <Link to="/dashboard/subscription" className="btn-light">{t('dash.subscription')}</Link>
    </div>
  );
}

/** Return page after the gateway checkout: confirmation comes from the server (webhook / gateway API), never from the URL. */
export function PaymentReturn() {
  const [params] = useSearchParams();
  const id = params.get('payment');
  const { t } = useI18n();
  const { refresh } = useAuth();
  const [p, setP] = useState<any>(null);
  const [tries, setTries] = useState(0);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    const check = async () => {
      setChecking(true);
      try {
        const r = await api(`/payments/${id}/refresh`, { method: 'POST' });
        if (!alive) return;
        setP(r.payment);
        if (r.payment.status === 'paid') await refresh();
      } catch { /* shown below */ } finally { if (alive) setChecking(false); }
    };
    check();
    return () => { alive = false; };
  }, [id, tries, refresh]);

  useEffect(() => {
    if (p?.status === 'pending' && tries < 5) {
      const h = setTimeout(() => setTries((n) => n + 1), 4000);
      return () => clearTimeout(h);
    }
  }, [p, tries]);

  if (!id) return <div className="container-x py-10"><Alert kind="error">Missing payment</Alert></div>;
  return (
    <div className="container-x max-w-xl space-y-5 py-16 text-center">
      <h1 className="text-2xl font-black">{t('pay.returnTitle')}</h1>
      {!p || (checking && p.status === 'pending') ? (
        <div className="flex items-center justify-center gap-3 text-brand-700"><Spinner /> {t('pay.checking')}</div>
      ) : p.status === 'paid' ? (
        <Alert kind="success">{t('pay.success')}</Alert>
      ) : p.status === 'pending' ? (
        <Alert kind="warning">{t('pay.stillPending')}</Alert>
      ) : (
        <Alert kind="error">{t('pay.failed')} ({t(`pay.status.${p.status}` as any)})</Alert>
      )}
      <div className="flex justify-center gap-3">
        {p?.status === 'pending' && <button className="btn-light" onClick={() => setTries((n) => n + 1)}>{t('pay.retry')}</button>}
        <Link to={p?.status === 'paid' ? '/dashboard' : '/subscribe'} className="btn-primary">{p?.status === 'paid' ? t('pay.goDashboard') : t('sub.subscribe')}</Link>
      </div>
    </div>
  );
}
