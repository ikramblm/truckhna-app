import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, img } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useData, fmtDate, fmtDateTime, fmtDZD, fmtNum } from '../../lib/data';
import { Alert, EmptyState, ErrorBox, Field, Icon, Modal, PageLoader, Spinner, StatusBadge, WilayaSelect, useAsync, Badge } from '../../components/ui';
import { Paywall } from '../Auth';
import { PageHead } from './DashLayout';

// ═════════ Overview ═════════
export function Overview() {
  const { t, lang } = useI18n();
  const { user, hasAccess, subscription } = useAuth();
  const sum = useAsync(() => api('/dashboard/summary'), []);
  const notifs = useAsync(() => api('/notifications'), []);
  if (!user) return null;
  const s = sum.data?.summary;
  const cards = user.role === 'customer'
    ? [['box', s?.total_requests, t('dash.totalRequests')], ['route', s?.active_requests, t('dash.activeRequests')], ['check', s?.completed, t('dash.completed')], ['heart', s?.favorites, t('dash.favorites')]]
    : [['truck', s?.vehicles, t('dash.vehicles')], ['route', s?.active_offers, t('dash.activeOffers')], ['box', s?.active_deliveries, t('dash.activeDeliveries')], ['star', s?.rating ? Number(s.rating).toFixed(1) : '—', t('dash.rating')]];
  const daysLeft = subscription ? Math.max(0, Math.ceil((new Date(subscription.access_ends_at || subscription.expires_at).getTime() - Date.now()) / 86400000)) : 0;

  return (
    <div className="space-y-6">
      <PageHead title={`${t('dash.hello')}، ${user.full_name}`} />
      {!hasAccess ? <Paywall /> : (
        <div className={`card flex flex-wrap items-center justify-between gap-4 p-5 ${daysLeft <= 3 ? 'ring-2 ring-amber-400' : ''}`}>
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-brand-100 text-brand-700"><Icon name="card" /></span>
            <div>
              <p className="font-black">{t('sub.active')} · {lang === 'ar' ? subscription?.plan_name_ar : subscription?.plan_name_fr}</p>
              <p className="text-sm text-neutral-500">{t('sub.until')} {fmtDate(subscription?.access_ends_at || subscription?.expires_at, lang)} · {daysLeft} {t('sub.daysLeft')}</p>
            </div>
          </div>
          <Link to="/subscribe" className="btn-light">{t('sub.renew')}</Link>
        </div>
      )}
      {sum.error ? <ErrorBox error={sum.error} /> : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {cards.map(([icon, n, label]) => (
            <div key={label as string} className="card p-4">
              <Icon name={icon as string} className="mb-2 size-5 text-brand-600" />
              <p className="text-2xl font-black">{n ?? '…'}</p>
              <p className="text-xs font-semibold text-neutral-500">{label as string}</p>
            </div>
          ))}
        </div>
      )}
      {!!Number(s?.pending_review) && <Alert kind="info">{fmtNum(Number(s.pending_review), lang)} {t('dash.pendingReview')}</Alert>}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-3 font-black">{t('dash.quick')}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {user.role === 'customer' ? (
              <>
                <Link className="btn-primary" to="/dashboard/requests/new"><Icon name="plus" className="size-4" />{t('dash.newRequest')}</Link>
                <Link className="btn-light" to="/trucks"><Icon name="truck" className="size-4" />{t('nav.trucks')}</Link>
                <Link className="btn-light" to="/dashboard/messages"><Icon name="chat" className="size-4" />{t('dash.messages')}</Link>
                <Link className="btn-light" to="/dashboard/favorites"><Icon name="heart" className="size-4" />{t('dash.favorites')}</Link>
              </>
            ) : (
              <>
                <Link className="btn-primary" to="/dashboard/offers/new"><Icon name="plus" className="size-4" />{t('dash.newOffer')}</Link>
                <Link className="btn-light" to="/dashboard/trucks"><Icon name="truck" className="size-4" />{t('dash.trucks')}</Link>
                <Link className="btn-light" to="/dashboard/available-cargo"><Icon name="box" className="size-4" />{t('dash.availableCargo')}</Link>
                <Link className="btn-light" to="/dashboard/deliveries"><Icon name="check" className="size-4" />{t('dash.deliveries')}</Link>
              </>
            )}
          </div>
        </div>
        <div className="card p-5">
          <h2 className="mb-3 font-black">{t('dash.recentNotifications')}</h2>
          {notifs.loading ? <PageLoader /> : notifs.data?.items.length ? (
            <ul className="divide-y divide-neutral-100">
              {notifs.data.items.slice(0, 5).map((n: any) => (
                <li key={n.id} className="py-2.5">
                  <Link to={n.link || '#'} className="block"><p className={`text-sm ${n.read_at ? 'text-neutral-600' : 'font-black'}`}>{n.title}</p>
                    <p className="text-xs text-neutral-400">{fmtDateTime(n.created_at, lang)}</p></Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-neutral-500">{t('notif.empty')}</p>}
        </div>
      </div>
    </div>
  );
}

// ═════════ Notifications ═════════
export function Notifications() {
  const { t, lang } = useI18n();
  const { data, loading, error, reload } = useAsync(() => api('/notifications'), []);
  const readAll = async () => { await api('/notifications/read-all', { method: 'POST' }); reload(); window.dispatchEvent(new Event('th:notifications-changed')); };
  const open = async (n: any) => { if (!n.read_at) { await api(`/notifications/${n.id}/read`, { method: 'POST' }); window.dispatchEvent(new Event('th:notifications-changed')); } };
  return (
    <div>
      <PageHead title={t('dash.notifications')} action={<button className="btn-light" onClick={readAll}>{t('act.markAllRead')}</button>} />
      {loading ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? <EmptyState icon="bell" title={t('notif.empty')} /> : (
        <ul className="card divide-y divide-neutral-100">
          {data.items.map((n: any) => (
            <li key={n.id}>
              <Link to={n.link || '#'} onClick={() => open(n)} className={`flex items-start gap-3 p-4 hover:bg-neutral-50 ${n.read_at ? '' : 'bg-brand-50/50'}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-brand-600'}`} />
                <div className="flex-1"><p className="font-bold">{n.title}</p>{n.body && <p className="text-sm text-neutral-600">{n.body}</p>}</div>
                <span className="shrink-0 text-xs text-neutral-400">{fmtDateTime(n.created_at, lang)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ═════════ Subscription & payments ═════════
export function SubscriptionPage() {
  const { t, lang, pick } = useI18n();
  const { hasAccess, subscription, refresh } = useAuth();
  const subs = useAsync(() => api('/subscriptions/me'), []);
  const pays = useAsync(() => api('/payments/mine'), []);
  useEffect(() => { refresh(); }, [refresh]);
  const cancel = async (id: string) => { await api(`/payments/${id}/cancel`, { method: 'POST' }); pays.reload(); };
  return (
    <div className="space-y-6">
      <PageHead title={t('dash.subscription')} action={<Link to="/subscribe" className="btn-primary">{hasAccess ? t('sub.renew') : t('sub.subscribe')}</Link>} />
      <div className={`card p-5 ${hasAccess ? '' : 'ring-2 ring-red-300'}`}>
        {hasAccess ? (
          <p className="font-black text-brand-800"><Icon name="check" className="me-1 inline size-5" />{t('sub.active')} — {t('sub.until')} {fmtDate(subscription?.access_ends_at || subscription?.expires_at, lang)}</p>
        ) : <p className="font-black text-red-700"><Icon name="lock" className="me-1 inline size-5" />{t('sub.inactive')}</p>}
        <p className="mt-1 text-sm text-neutral-500">{t('sub.renewNote')}</p>
      </div>
      <div className="card overflow-x-auto">
        <h2 className="p-4 font-black">{t('sub.history')}</h2>
        {subs.loading ? <PageLoader /> : subs.error ? <ErrorBox error={subs.error} /> : (
          <table className="table-x"><thead><tr><th>{t('pay.plan')}</th><th>{t('pay.via')}</th><th>{t('form.availableFrom')}</th><th>{t('form.availableTo')}</th><th>{t('pay.status')}</th></tr></thead>
            <tbody>{subs.data.history.map((s: any) => {
              const now = Date.now(); const st = new Date(s.starts_at).getTime(); const en = new Date(s.expires_at).getTime();
              const state = s.status === 'cancelled' ? 'cancelled' : en <= now || s.status === 'expired' ? 'expired' : st > now ? 'upcoming' : 'active';
              return (
                <tr key={s.id}>
                  <td className="font-bold">{pick(s.plan_name_ar, s.plan_name_fr) || '—'}</td>
                  <td>{s.source === 'payment' ? t('sub.paid') : t('sub.grant')}</td>
                  <td>{fmtDate(s.starts_at, lang)}</td><td>{fmtDate(s.expires_at, lang)}</td>
                  <td><Badge value={state === 'upcoming' ? 'pending' : state} label={state === 'upcoming' ? t('sub.upcoming') : t(`status.${state}` as any)} /></td>
                </tr>
              );
            })}
            {!subs.data.history.length && <tr><td colSpan={5} className="text-center text-neutral-500">{t('sub.inactive')}</td></tr>}</tbody></table>
        )}
      </div>
      <div className="card overflow-x-auto">
        <h2 className="p-4 font-black">{t('sub.payments')}</h2>
        {pays.loading ? <PageLoader /> : pays.error ? <ErrorBox error={pays.error} /> : (
          <table className="table-x"><thead><tr><th>{t('pay.date')}</th><th>{t('pay.plan')}</th><th>{t('pay.amount')}</th><th>{t('pay.via')}</th><th>{t('pay.status')}</th><th></th></tr></thead>
            <tbody>{pays.data.items.map((p: any) => (
              <tr key={p.id}>
                <td>{fmtDate(p.created_at, lang)}</td><td>{pick(p.plan_snapshot.name_ar, p.plan_snapshot.name_fr)}</td>
                <td className="font-bold">{fmtDZD(p.amount_dzd, lang)}</td><td>{t(`pay.method.${p.method}` as any)}</td>
                <td><StatusBadge ns="pay.status" value={p.status} /></td>
                <td className="whitespace-nowrap">
                  {p.provider === 'bank_transfer' && ['pending', 'awaiting_review', 'rejected', 'paid'].includes(p.status) && <Link className="btn-ghost !py-1 text-xs" to={`/payment/${p.id}`}>{t('act.view')}</Link>}
                  {p.provider === 'chargily' && p.status === 'pending' && p.checkout_url && <a className="btn-ghost !py-1 text-xs" href={p.checkout_url}>{t('sub.pay')}</a>}
                  {p.status === 'pending' && <button className="btn-ghost !py-1 text-xs text-red-600" onClick={() => cancel(p.id)}>{t('pay.cancel')}</button>}
                </td>
              </tr>
            ))}
            {!pays.data.items.length && <tr><td colSpan={6} className="text-center text-neutral-500">—</td></tr>}</tbody></table>
        )}
      </div>
    </div>
  );
}

// ═════════ Messages ═════════
export function Messages() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { hasAccess } = useAuth();
  const list = useAsync(() => (hasAccess ? api('/conversations') : Promise.resolve({ items: [] })), [hasAccess, id]);
  useEffect(() => {
    if (!hasAccess) return;
    const h = setInterval(() => list.reload(), 15000);
    return () => clearInterval(h);
  }, [hasAccess]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hasAccess) return <><PageHead title={t('dash.messages')} /><Paywall /></>;
  return (
    <div>
      <PageHead title={t('dash.messages')} />
      <div className="card grid min-h-[560px] overflow-hidden md:grid-cols-[280px_1fr]">
        <ul className={`divide-y divide-neutral-100 border-neutral-100 md:border-e ${id ? 'hidden md:block' : ''}`}>
          {list.loading && !list.data ? <PageLoader /> : !list.data?.items.length ? <li className="p-6 text-center text-sm text-neutral-500">{t('msg.empty')}</li> :
            list.data.items.map((c: any) => (
              <li key={c.id}>
                <Link to={`/dashboard/messages/${c.id}`} className={`flex items-center gap-3 p-3 hover:bg-neutral-50 ${c.id === id ? 'bg-brand-50' : ''}`}>
                  <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-100 font-black text-brand-800">
                    {c.other_avatar ? <img src={img(c.other_avatar)} alt="" className="h-full w-full object-cover" /> : c.other_name?.[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-black">{c.other_name}</p><span className="shrink-0 text-[10px] text-neutral-400">{fmtDateTime(c.last_message_at, lang)}</span></div>
                    <p className="truncate text-xs text-neutral-500">{c.last_body || '…'}</p>
                  </div>
                  {c.unread > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">{c.unread}</span>}
                </Link>
              </li>
            ))}
        </ul>
        <div className={`${id ? '' : 'hidden md:flex'} min-w-0 flex-col md:flex`}>
          {id ? <Thread id={id} onSent={list.reload} /> : <div className="m-auto text-sm text-neutral-400">{t('msg.select')}</div>}
        </div>
      </div>
    </div>
  );
}

function Thread({ id, onSent }: { id: string; onSent: () => void }) {
  const { t, lang, err } = useI18n();
  const { user } = useAuth();
  const nav = useNavigate();
  const { data, error, loading, reload } = useAsync(() => api(`/conversations/${id}/messages`), [id]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState<unknown>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data]);
  useEffect(() => { const h = setInterval(reload, 8000); return () => clearInterval(h); }, [reload]);
  useEffect(() => { if (data) window.dispatchEvent(new Event('th:notifications-changed')); }, [data]);

  const send = async (payload: any) => {
    setBusy(true); setSendErr(null);
    try { await api(`/conversations/${id}/messages`, { body: payload }); setBody(''); reload(); onSent(); return true; }
    catch (e) { setSendErr(e); return false; } finally { setBusy(false); }
  };

  if (loading && !data) return <PageLoader />;
  if (error) return <div className="p-4"><ErrorBox error={error} /></div>;
  const { other, context, items } = data;
  const canAssign = user?.role === 'customer' && context.cargo && context.cargo.status === 'open' && context.cargo.customer_id === user.id;

  return (
    <>
      <div className="flex items-center gap-3 border-b border-neutral-100 p-3">
        <button className="btn-ghost !p-1.5 md:hidden" onClick={() => nav('/dashboard/messages')}><Icon name="arrow" className="size-4 ltr:rotate-180" /></button>
        <div className="flex-1">
          <p className="font-black">{other.full_name}</p>
          <p className="text-xs text-neutral-500">{t(`role.${other.role}` as any)}
            {context.cargo && <> · {t('msg.about')}: <Link className="text-brand-700" to={`/cargo/${context.cargo.id}`}>{context.cargo.title}</Link></>}
            {context.offer && <> · {t('msg.about')}: <Link className="text-brand-700" to={`/trucks/${context.offer.id}`}>{context.offer.title}</Link></>}</p>
        </div>
        {other.role === 'provider' && <Link className="btn-ghost !py-1 text-xs" to={`/providers/${other.id}`}>{t('act.view')}</Link>}
      </div>
      {canAssign && <AssignBar cargoId={context.cargo.id} providerId={other.id} onDone={reload} />}
      <div className="flex-1 space-y-3 overflow-y-auto bg-neutral-50 p-4" style={{ maxHeight: 440 }}>
        {items.map((m: any) => {
          const mine = m.sender_id === user?.id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${mine ? 'bg-brand-700 text-white' : 'bg-white'}`}>
                {m.kind === 'delivery_info' ? <DeliveryCard meta={m.meta} mine={mine} /> : <p className="whitespace-pre-line break-words">{m.body}</p>}
                <p className={`mt-1 text-[10px] ${mine ? 'text-brand-100' : 'text-neutral-400'}`}>{fmtDateTime(m.created_at, lang)}{mine && m.read_at && ' ✓✓'}</p>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {!!sendErr && <div className="px-3 pt-2"><Alert kind="error">{err(sendErr)}</Alert></div>}
      <form className="flex items-end gap-2 border-t border-neutral-100 p-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send({ kind: 'text', body }); }}>
        <button type="button" className="btn-light !p-2.5" title={t('msg.deliveryInfo')} onClick={() => setInfoOpen(true)}><Icon name="doc" className="size-4" /></button>
        <textarea className="input min-h-11 flex-1 resize-none" rows={1} maxLength={4000} placeholder={t('msg.placeholder')} value={body}
          onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (body.trim()) send({ kind: 'text', body }); } }} />
        <button className="btn-primary" disabled={busy || !body.trim()}>{busy ? <Spinner className="size-4" /> : t('act.send')}</button>
      </form>
      <DeliveryInfoModal open={infoOpen} onClose={() => setInfoOpen(false)} onSubmit={async (meta) => { if (await send({ kind: 'delivery_info', meta })) setInfoOpen(false); }} />
    </>
  );
}

function AssignBar({ cargoId, providerId, onDone }: { cargoId: string; providerId: string; onDone: () => void }) {
  const { t, err } = useI18n();
  const [state, setState] = useState<{ busy?: boolean; error?: unknown; done?: boolean }>({});
  if (state.done) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm">
      <span className="font-bold text-amber-900">{t('msg.assignHere')}</span>
      <button className="btn-primary !py-1.5" disabled={state.busy} onClick={async () => {
        setState({ busy: true });
        try { await api(`/cargo/${cargoId}/assign`, { body: { provider_id: providerId } }); setState({ done: true }); onDone(); }
        catch (e) { setState({ error: e }); }
      }}>{t('act.assign')}</button>
      {!!state.error && <p className="w-full text-xs font-bold text-red-700">{err(state.error)}</p>}
    </div>
  );
}

function DeliveryCard({ meta, mine }: { meta: any; mine: boolean }) {
  const { t, lang } = useI18n();
  const rows: [string, any][] = [
    [t('cargo.pickup'), meta?.pickup_address], [t('cargo.dropoff'), meta?.dropoff_address],
    [t('cargo.date'), meta?.pickup_date && `${fmtDate(meta.pickup_date, lang)}${meta.pickup_time ? ` · ${meta.pickup_time}` : ''}`],
    [t('msg.contactName'), meta?.contact_name], [t('msg.contactPhone'), meta?.contact_phone],
    [t('offer.price'), meta?.price_dzd != null ? fmtDZD(meta.price_dzd, lang) : null], [t('msg.notes'), meta?.notes],
  ];
  return (
    <div className="min-w-56 space-y-1">
      <p className="mb-1 flex items-center gap-1 font-black"><Icon name="doc" className="size-4" />{t('msg.deliveryCard')}</p>
      {rows.filter(([, v]) => v).map(([k, v]) => <p key={k} className="text-xs"><span className={mine ? 'text-brand-100' : 'text-neutral-500'}>{k}: </span><b>{v}</b></p>)}
    </div>
  );
}

function DeliveryInfoModal({ open, onClose, onSubmit }: { open: boolean; onClose: () => void; onSubmit: (m: any) => void }) {
  const { t } = useI18n();
  const [m, setM] = useState<any>({});
  const set = (k: string, v: string) => setM((s: any) => ({ ...s, [k]: v }));
  return (
    <Modal open={open} title={t('msg.deliveryInfo')} onClose={onClose}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSubmit(Object.fromEntries(Object.entries(m).filter(([, v]) => v !== ''))); }}>
        <Field label={t('form.pickupAddress')} className="sm:col-span-2"><input className="input" maxLength={300} onChange={(e) => set('pickup_address', e.target.value)} /></Field>
        <Field label={t('form.dropoffAddress')} className="sm:col-span-2"><input className="input" maxLength={300} onChange={(e) => set('dropoff_address', e.target.value)} /></Field>
        <Field label={t('form.pickupDate')}><input type="date" className="input" onChange={(e) => set('pickup_date', e.target.value)} /></Field>
        <Field label={t('msg.time')}><input type="time" className="input" onChange={(e) => set('pickup_time', e.target.value)} /></Field>
        <Field label={t('msg.contactName')}><input className="input" maxLength={120} onChange={(e) => set('contact_name', e.target.value)} /></Field>
        <Field label={t('msg.contactPhone')}><input className="input" maxLength={20} dir="ltr" onChange={(e) => set('contact_phone', e.target.value)} /></Field>
        <Field label={t('form.price')}><input type="number" min={0} className="input" onChange={(e) => set('price_dzd', e.target.value)} /></Field>
        <Field label={t('msg.notes')} className="sm:col-span-2"><textarea className="input" rows={2} maxLength={500} onChange={(e) => set('notes', e.target.value)} /></Field>
        <button className="btn-primary sm:col-span-2">{t('act.send')}</button>
      </form>
    </Modal>
  );
}

// ═════════ Settings ═════════
export function Settings() {
  const { t, err, setLang } = useI18n();
  const { user, refresh } = useAuth();
  const { wilayas } = useData();
  const { data, loading, error, reload } = useAsync(() => api('/account/profile'), []);
  const [f, setF] = useState<any>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [pwMsg, setPwMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  useEffect(() => { if (data) setF(data.profile); }, [data]);
  if (loading || !f) return error ? <ErrorBox error={error} onRetry={reload} /> : <PageLoader />;
  const set = (k: string, v: unknown) => setF((s: any) => ({ ...s, [k]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    try {
      await api('/account/profile', { method: 'PUT', body: {
        full_name: f.full_name, phone: f.phone, wilaya_code: f.wilaya_code, address: f.address, bio: f.bio, language: f.language,
        email_notifications: f.email_notifications, company_name: f.company_name, tax_id: f.tax_id, business_name: f.business_name,
        license_number: f.license_number, years_experience: f.years_experience, service_wilayas: f.service_wilayas,
      } });
      setLang(f.language); await refresh(); setMsg({ kind: 'success', text: t('form.saved') });
    } catch (e2) { setMsg({ kind: 'error', text: err(e2) }); }
  };
  const avatar = async (file: File) => {
    const fd = new FormData(); fd.append('avatar', file);
    try { const r = await api('/account/avatar', { form: fd }); set('avatar_path', r.avatar_path); refresh(); } catch (e2) { setMsg({ kind: 'error', text: err(e2) }); }
  };

  return (
    <div className="space-y-6">
      <PageHead title={t('dash.settings')} />
      <form className="card space-y-4 p-5" onSubmit={save}>
        <h2 className="font-black">{t('settings.profile')}</h2>
        <div className="flex items-center gap-4">
          <span className="grid size-16 place-items-center overflow-hidden rounded-2xl bg-brand-100 text-brand-800">
            {f.avatar_path ? <img src={img(f.avatar_path)} alt="" className="h-full w-full object-cover" /> : <Icon name="user" className="size-7" />}
          </span>
          <label className="btn-light cursor-pointer"><Icon name="camera" className="size-4" />{t('settings.avatar')}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && avatar(e.target.files[0])} /></label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('auth.fullName')}><input className="input" required value={f.full_name || ''} onChange={(e) => set('full_name', e.target.value)} /></Field>
          <Field label={t('auth.email')}><input className="input" value={user?.email || ''} disabled dir="ltr" /></Field>
          <Field label={t('auth.phone')}><input className="input" required pattern="0[5-7][0-9]{8}" value={f.phone || ''} onChange={(e) => set('phone', e.target.value)} dir="ltr" /></Field>
          <Field label={t('auth.wilaya')}><WilayaSelect required value={f.wilaya_code} onChange={(v) => set('wilaya_code', v)} /></Field>
          <Field label={t('settings.address')} className="sm:col-span-2"><input className="input" maxLength={300} value={f.address || ''} onChange={(e) => set('address', e.target.value)} /></Field>
          {user?.role === 'customer' && <>
            <Field label={t('auth.company')}><input className="input" maxLength={160} value={f.company_name || ''} onChange={(e) => set('company_name', e.target.value)} /></Field>
            <Field label={t('settings.taxId')}><input className="input" maxLength={40} value={f.tax_id || ''} onChange={(e) => set('tax_id', e.target.value)} /></Field>
          </>}
          {user?.role === 'provider' && <>
            <Field label={t('auth.business')}><input className="input" maxLength={160} value={f.business_name || ''} onChange={(e) => set('business_name', e.target.value)} /></Field>
            <Field label={t('settings.license')}><input className="input" maxLength={60} value={f.license_number || ''} onChange={(e) => set('license_number', e.target.value)} /></Field>
            <Field label={t('settings.years')}><input type="number" min={0} max={70} className="input" value={f.years_experience ?? ''} onChange={(e) => set('years_experience', e.target.value)} /></Field>
            <Field label={t('settings.serviceWilayas')}>
              <select multiple className="input h-28" value={(f.service_wilayas || []).map(String)} onChange={(e) => set('service_wilayas', Array.from(e.target.selectedOptions).map((o) => Number(o.value)))}>
                {wilayas.map((w) => <option key={w.code} value={w.code}>{String(w.code).padStart(2, '0')} - {w.name_ar} / {w.name_fr}</option>)}
              </select>
            </Field>
          </>}
          <Field label={t('settings.bio')} className="sm:col-span-2"><textarea className="input" rows={3} maxLength={1000} value={f.bio || ''} onChange={(e) => set('bio', e.target.value)} /></Field>
          <Field label={t('settings.language')}>
            <select className="input" value={f.language} onChange={(e) => set('language', e.target.value)}><option value="ar">العربية</option><option value="fr">Français</option></select>
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm font-bold"><input type="checkbox" className="size-4 accent-brand-700" checked={!!f.email_notifications} onChange={(e) => set('email_notifications', e.target.checked)} />{t('settings.emailNotif')}</label>
        </div>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <button className="btn-primary">{t('act.save')}</button>
      </form>
      <form className="card space-y-4 p-5" onSubmit={async (e) => {
        e.preventDefault(); setPwMsg(null);
        try { await api('/auth/change-password', { body: pw }); setPw({ current_password: '', new_password: '' }); setPwMsg({ kind: 'success', text: t('form.saved') }); }
        catch (e2) { setPwMsg({ kind: 'error', text: err(e2) }); }
      }}>
        <h2 className="font-black">{t('settings.security')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.currentPassword')}><input type="password" className="input" required autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} dir="ltr" /></Field>
          <Field label={t('settings.newPassword')} hint={t('auth.passwordHint')}><input type="password" className="input" required minLength={8} autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} dir="ltr" /></Field>
        </div>
        {pwMsg && <Alert kind={pwMsg.kind}>{pwMsg.text}</Alert>}
        <button className="btn-dark">{t('settings.changePassword')}</button>
      </form>
    </div>
  );
}
