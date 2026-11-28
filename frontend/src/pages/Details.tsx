import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, img } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { useData, vehicleLabel, cargoLabel, fmtDate, fmtDZD, fmtWeight, fmtNum } from '../lib/data';
import { Alert, ErrorBox, Icon, Modal, PageLoader, Spinner, Stars, StatusBadge, useAsync } from '../components/ui';
import { RouteMap } from '../components/MapView';
import { Paywall } from './Auth';

function Gallery({ photos }: { photos: string[] }) {
  const [i, setI] = useState(0);
  if (!photos?.length) return null;
  return (
    <div className="space-y-2">
      <img src={img(photos[i])} alt="" className="h-72 w-full rounded-2xl object-cover sm:h-96" />
      {photos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {photos.map((p, k) => (
            <button key={p} onClick={() => setI(k)} className={`shrink-0 overflow-hidden rounded-lg ring-2 ${k === i ? 'ring-brand-600' : 'ring-transparent'}`}>
              <img src={img(p)} alt="" className="h-16 w-24 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReportButton({ type, id }: { type: 'user' | 'cargo_request' | 'truck_offer' | 'message'; id: string }) {
  const { t, err } = useI18n();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ reason: '', details: '' });
  const [state, setState] = useState<{ busy?: boolean; ok?: boolean; error?: unknown }>({});
  const reasons = ['محتوى مضلل / Annonce trompeuse', 'احتيال / Fraude', 'سلوك غير لائق / Comportement inapproprié', 'أخرى / Autre'];
  return (
    <>
      <button className="btn-ghost !px-2 text-xs text-neutral-500" onClick={() => setOpen(true)}><Icon name="flag" className="size-4" />{t('report')}</button>
      <Modal open={open} title={t('report.title')} onClose={() => { setOpen(false); setState({}); }}>
        {state.ok ? <Alert kind="success">{t('report.sent')}</Alert> : (
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault(); setState({ busy: true });
            try { await api('/reports', { body: { target_type: type, target_id: id, ...f } }); setState({ ok: true }); }
            catch (e2) { setState({ error: e2 }); }
          }}>
            <label className="block"><span className="label">{t('report.reason')}</span>
              <select className="input" required value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })}>
                <option value="">—</option>{reasons.map((r) => <option key={r}>{r}</option>)}
              </select></label>
            <label className="block"><span className="label">{t('report.details')}</span>
              <textarea className="input" rows={4} maxLength={2000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></label>
            {!!state.error && <Alert kind="error">{err(state.error)}</Alert>}
            <button className="btn-danger" disabled={state.busy}>{t('act.send')}</button>
          </form>
        )}
      </Modal>
    </>
  );
}

/** Opens (or reuses) a conversation with the other party, then navigates to it. */
export function ContactButton({ otherId, cargoId, offerId, className = 'btn-primary' }: { otherId: string; cargoId?: string; offerId?: string; className?: string }) {
  const { t, err } = useI18n();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <button className={className} disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const r = await api('/conversations', { body: { other_user_id: otherId, cargo_request_id: cargoId, truck_offer_id: offerId } });
          nav(`/dashboard/messages/${r.conversation.id}`);
        } catch (e) { setError(e); setBusy(false); }
      }}>{busy ? <Spinner className="size-4" /> : <Icon name="chat" className="size-4" />}{t('contact.message')}</button>
      {!!error && <p className="text-xs font-bold text-red-600">{err(error)}</p>}
    </>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null;
  return <div className="rounded-xl bg-neutral-50 p-3"><dt className="text-xs text-neutral-500">{label}</dt><dd className="mt-0.5 font-bold">{value}</dd></div>;
}

export function OfferDetail() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { user, hasAccess } = useAuth();
  const { wName, byCode } = useData();
  const { data, error, loading, reload, setData } = useAsync(() => (hasAccess ? api(`/market/offers/${id}`) : Promise.resolve(null)), [id, hasAccess]);
  if (!hasAccess) return <div className="container-x py-12"><Paywall /></div>;
  if (loading) return <PageLoader />;
  if (error) return <div className="container-x py-10"><ErrorBox error={error} onRetry={reload} /></div>;
  const o = data.offer;
  const from = byCode[o.from_wilaya]; const to = o.to_wilaya ? byCode[o.to_wilaya] : null;
  const toggleFav = async () => {
    await api(`/favorites/${o.provider_id}`, { method: o.is_favorite ? 'DELETE' : 'POST' });
    setData({ offer: { ...o, is_favorite: !o.is_favorite } });
  };

  return (
    <div className="container-x grid gap-8 py-8 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Link to="/trucks" className="btn-ghost !px-0 text-sm"><Icon name="arrow" className="size-4 ltr:rotate-180" />{t('market.trucks')}</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="chip mb-2 bg-brand-100 text-brand-800"><Icon name="truck" className="size-3.5" />{vehicleLabel(o.vehicle_type, lang)}</p>
            <h1 className="text-2xl font-black sm:text-3xl">{o.title}</h1>
            <p className="mt-2 font-bold text-neutral-600">{wName(o.from_wilaya)} ← {o.to_wilaya ? wName(o.to_wilaya) : t('anywhere')}</p>
          </div>
          {o.provider_id === user?.id && <StatusBadge ns="mod" value={o.moderation} />}
        </div>
        <Gallery photos={o.photos} />
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Detail label={t('offer.capacity')} value={fmtWeight(o.available_capacity_kg, lang)} />
          <Detail label={t('offer.available')} value={`${fmtDate(o.available_from, lang)} – ${fmtDate(o.available_to, lang)}`} />
          <Detail label={t('offer.price')} value={o.price_unit === 'negotiable' || o.price_dzd == null ? t('offer.negotiable') : `${fmtDZD(o.price_dzd, lang)} ${t(`unit.${o.price_unit}` as any)}`} />
          <Detail label={t('offer.vehicle')} value={[o.brand, o.model, o.year].filter(Boolean).join(' ')} />
          <Detail label={t('form.capacity')} value={fmtWeight(o.capacity_kg, lang)} />
          <Detail label={t('form.volume')} value={o.volume_m3 ? `${fmtNum(o.volume_m3, lang)} m³` : null} />
          <Detail label={t('offer.via')} value={o.via_wilayas?.map((w: number) => wName(w)).join('، ')} />
          <Detail label={t('offer.accepts')} value={o.accepted_cargo?.map((c: string) => cargoLabel(c, lang)).join('، ')} />
          <Detail label={t('form.refrigerated')} value={o.has_refrigeration ? t('common.yes') : null} />
        </dl>
        {o.description && <p className="card whitespace-pre-line p-5 leading-8 text-neutral-700">{o.description}</p>}
        {from && <RouteMap from={[from.lat, from.lng]} to={to ? [to.lat, to.lng] : null} />}
      </div>
      <aside className="space-y-4">
        <div className="card sticky top-20 space-y-4 p-5">
          <p className="text-xs font-bold text-neutral-500">{t('offer.provider')}</p>
          <Link to={`/providers/${o.provider_id}`} className="block">
            <p className="text-lg font-black hover:text-brand-700">{o.business_name || o.provider_name}</p>
            {o.business_name && <p className="text-sm text-neutral-500">{o.provider_name}</p>}
          </Link>
          <div className="flex items-center gap-3"><Stars value={o.rating_avg} count={o.rating_count} />{o.is_verified && <span className="chip bg-brand-100 text-brand-800"><Icon name="shield" className="size-3.5" />{t('offer.verified')}</span>}</div>
          {user?.role === 'customer' && (
            <>
              <ContactButton otherId={o.provider_id} offerId={o.id} className="btn-primary w-full" />
              {o.provider_phone && <a href={`tel:${o.provider_phone}`} className="btn-light w-full" dir="ltr"><Icon name="phone" className="size-4" />{o.provider_phone}</a>}
              <button className="btn-ghost w-full" onClick={toggleFav}><Icon name="heart" className={`size-4 ${o.is_favorite ? 'fill-red-500 text-red-500' : ''}`} />{o.is_favorite ? t('favorite.remove') : t('favorite.add')}</button>
            </>
          )}
          {user && o.provider_id !== user.id && <ReportButton type="truck_offer" id={o.id} />}
        </div>
      </aside>
    </div>
  );
}

export function CargoDetail() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { user, hasAccess } = useAuth();
  const { wName } = useData();
  const { data, error, loading, reload } = useAsync(() => (hasAccess ? api(`/market/cargo/${id}`) : Promise.resolve(null)), [id, hasAccess]);
  if (!hasAccess) return <div className="container-x py-12"><Paywall /></div>;
  if (loading) return <PageLoader />;
  if (error) return <div className="container-x py-10"><ErrorBox error={error} onRetry={reload} /></div>;
  const c = data.cargo;
  const dims = [c.length_m, c.width_m, c.height_m].every((x) => x) ? `${c.length_m} × ${c.width_m} × ${c.height_m}` : null;

  return (
    <div className="container-x grid gap-8 py-8 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Link to="/cargo" className="btn-ghost !px-0 text-sm"><Icon name="arrow" className="size-4 ltr:rotate-180" />{t('market.cargo')}</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="chip mb-2 bg-amber-100 text-amber-800"><Icon name="box" className="size-3.5" />{cargoLabel(c.cargo_type, lang)}</p>
            <h1 className="text-2xl font-black sm:text-3xl">{c.title}</h1>
            <p className="mt-2 font-bold text-neutral-600">{wName(c.pickup_wilaya)} ← {wName(c.dropoff_wilaya)}</p>
          </div>
          <div className="flex gap-2"><StatusBadge ns="status" value={c.status} />{c.customer_id === user?.id && <StatusBadge ns="mod" value={c.moderation} />}</div>
        </div>
        <Gallery photos={c.photos} />
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Detail label={t('cargo.weight')} value={fmtWeight(c.weight_kg, lang)} />
          <Detail label={t('cargo.dimensions')} value={dims} />
          <Detail label={t('cargo.date')} value={`${fmtDate(c.pickup_date, lang)}${c.flexible_date ? ` (${t('cargo.flexible')})` : ''}`} />
          <Detail label={t('cargo.budget')} value={c.budget_dzd ? fmtDZD(c.budget_dzd, lang) : t('offer.negotiable')} />
          <Detail label={t('cargo.vehiclePref')} value={vehicleLabel(c.vehicle_type, lang)} />
          <Detail label={t('cargo.pickup')} value={c.pickup_address} />
          <Detail label={t('cargo.dropoff')} value={c.dropoff_address} />
        </dl>
        {c.description && <p className="card whitespace-pre-line p-5 leading-8 text-neutral-700">{c.description}</p>}
        <CargoRoute c={c} />
      </div>
      <aside>
        <div className="card sticky top-20 space-y-4 p-5">
          <p className="text-xs font-bold text-neutral-500">{t('cargo.customer')}</p>
          <p className="text-lg font-black">{c.company_name || c.customer_name}</p>
          {c.company_name && <p className="-mt-3 text-sm text-neutral-500">{c.customer_name}</p>}
          {user?.role === 'provider' && c.status === 'open' && (
            <>
              <ContactButton otherId={c.customer_id} cargoId={c.id} className="btn-primary w-full" />
              {c.customer_phone && <a href={`tel:${c.customer_phone}`} className="btn-light w-full" dir="ltr"><Icon name="phone" className="size-4" />{c.customer_phone}</a>}
            </>
          )}
          {c.customer_id === user?.id && <Link to="/dashboard/requests" className="btn-light w-full">{t('dash.requests')}</Link>}
          {user && c.customer_id !== user.id && <ReportButton type="cargo_request" id={c.id} />}
        </div>
      </aside>
    </div>
  );
}

function CargoRoute({ c }: { c: any }) {
  const { byCode } = useData();
  const f = c.pickup_lat ? [Number(c.pickup_lat), Number(c.pickup_lng)] : byCode[c.pickup_wilaya] ? [byCode[c.pickup_wilaya].lat, byCode[c.pickup_wilaya].lng] : null;
  const d = c.dropoff_lat ? [Number(c.dropoff_lat), Number(c.dropoff_lng)] : byCode[c.dropoff_wilaya] ? [byCode[c.dropoff_wilaya].lat, byCode[c.dropoff_wilaya].lng] : null;
  if (!f) return null;
  return <RouteMap from={f as [number, number]} to={d as [number, number] | null} />;
}

export function ProviderProfile() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { user, hasAccess } = useAuth();
  const { wName } = useData();
  const { data, error, loading, reload } = useAsync(() => (hasAccess ? api(`/market/providers/${id}`) : Promise.resolve(null)), [id, hasAccess]);
  if (!hasAccess) return <div className="container-x py-12"><Paywall /></div>;
  if (loading) return <PageLoader />;
  if (error) return <div className="container-x py-10"><ErrorBox error={error} onRetry={reload} /></div>;
  const { provider: p, vehicles, reviews } = data;
  return (
    <div className="container-x space-y-6 py-8">
      <div className="card flex flex-wrap items-center gap-5 p-6">
        <div className="grid size-20 place-items-center overflow-hidden rounded-2xl bg-brand-100 text-brand-800">
          {p.avatar_path ? <img src={img(p.avatar_path)} alt="" className="h-full w-full object-cover" /> : <Icon name="truck" className="size-9" />}
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-black">{p.business_name || p.full_name}</h1>
          <p className="text-neutral-500">{p.business_name && `${p.full_name} · `}{wName(p.wilaya_code)} · {t('common.since')} {fmtDate(p.member_since, lang)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3"><Stars value={p.rating_avg} count={p.rating_count} />
            {p.is_verified && <span className="chip bg-brand-100 text-brand-800"><Icon name="shield" className="size-3.5" />{t('offer.verified')}</span>}
            {p.years_experience != null && <span className="chip bg-neutral-100">{p.years_experience} {t('settings.years')}</span>}</div>
        </div>
        {user?.role === 'customer' && <div className="w-full sm:w-auto"><ContactButton otherId={p.user_id} /></div>}
      </div>
      {p.bio && <p className="card p-5 leading-8">{p.bio}</p>}
      <h2 className="text-xl font-black">{t('dash.trucks')}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {vehicles.map((v: any) => (
          <div key={v.id} className="card overflow-hidden">
            {v.photos[0] && <img src={img(v.photos[0])} alt="" className="h-40 w-full object-cover" />}
            <div className="p-4"><p className="font-black">{vehicleLabel(v.vehicle_type, lang)}</p><p className="text-sm text-neutral-500">{[v.brand, v.model, v.year].filter(Boolean).join(' ')} · {fmtWeight(v.capacity_kg, lang)}</p></div>
          </div>
        ))}
      </div>
      {reviews.length > 0 && (
        <>
          <h2 className="text-xl font-black">{t('common.reviews')}</h2>
          <div className="space-y-3">{reviews.map((r: any, i: number) => (
            <div key={i} className="card p-4"><div className="flex items-center justify-between"><p className="font-bold">{r.customer_name}</p><Stars value={r.rating} /></div>{r.comment && <p className="mt-2 text-sm text-neutral-600">{r.comment}</p>}</div>
          ))}</div>
        </>
      )}
      {user && user.id !== p.user_id && <ReportButton type="user" id={p.user_id} />}
    </div>
  );
}
