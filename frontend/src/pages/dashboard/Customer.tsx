import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, img } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useData, cargoLabel, fmtDate, fmtDZD, fmtWeight, today } from '../../lib/data';
import { Alert, CargoSelect, EmptyState, ErrorBox, Field, Icon, Modal, PageLoader, Spinner, Stars, StatusBadge, VehicleSelect, WilayaSelect, useAsync } from '../../components/ui';
import { LocationPicker } from '../../components/MapView';
import { Paywall } from '../Auth';
import { PageHead } from './DashLayout';

/** Upload / delete photos for a cargo request or vehicle. */
export function PhotoManager({ base, photos, onChange }: { base: string; photos: { id: string; path: string }[]; onChange: (p: any[]) => void }) {
  const { t, err } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const upload = async (files: FileList) => {
    setBusy(true); setError(null);
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('photos', f));
    try { const r = await api(`${base}/photos`, { form: fd }); onChange(r.photos); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const del = async (pid: string) => {
    try { await api(`${base}/photos/${pid}`, { method: 'DELETE' }); onChange(photos.filter((p) => p.id !== pid)); } catch (e) { setError(e); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {photos.map((p) => (
          <div key={p.id} className="relative">
            <img src={img(p.path)} alt="" className="h-24 w-32 rounded-xl object-cover" />
            <button type="button" onClick={() => del(p.id)} className="absolute -top-2 -end-2 grid size-6 place-items-center rounded-full bg-red-600 text-white shadow" aria-label={t('act.delete')}><Icon name="x" className="size-3.5" /></button>
          </div>
        ))}
        {photos.length < 6 && (
          <label className="grid h-24 w-32 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-neutral-300 text-neutral-500 hover:border-brand-500 hover:text-brand-700">
            {busy ? <Spinner /> : <span className="flex flex-col items-center text-xs font-bold"><Icon name="camera" />{t('act.addPhotos')}</span>}
            <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => e.target.files?.length && upload(e.target.files)} />
          </label>
        )}
      </div>
      {!!error && <Alert kind="error">{err(error)}</Alert>}
    </div>
  );
}

// ═════════ My cargo requests ═════════
export function MyRequests() {
  const { t, lang } = useI18n();
  const { wName } = useData();
  const { hasAccess } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const { data, error, loading, reload } = useAsync(() => (hasAccess ? api(`/cargo/mine${status ? `?status=${status}` : ''}`) : Promise.resolve(null)), [status, hasAccess]);
  const [assign, setAssign] = useState<any>(null);
  const [review, setReview] = useState<any>(null);
  const [actErr, setActErr] = useState<unknown>(null);
  const { err } = useI18n();
  if (!hasAccess) return <><PageHead title={t('dash.requests')} /><Paywall /></>;

  const act = async (path: string, body?: any) => {
    setActErr(null);
    try { await api(path, { body: body ?? {} }); reload(); } catch (e) { setActErr(e); }
  };
  const tabs = [['', t('dash.all')], ['active', t('dash.myActive')], ['delivered', t('dash.myCompleted')], ['cancelled', t('status.cancelled')]];

  return (
    <div>
      <PageHead title={t('dash.requests')} action={<Link to="/dashboard/requests/new" className="btn-primary"><Icon name="plus" className="size-4" />{t('dash.newRequest')}</Link>} />
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {tabs.map(([v, l]) => (
          <button key={v} onClick={() => setParams(v ? { status: v } : {})} className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-bold ${status === v ? 'bg-brand-900 text-white' : 'bg-white text-neutral-600 ring-1 ring-black/10'}`}>{l}</button>
        ))}
      </div>
      {!!actErr && <div className="mb-3"><Alert kind="error" onClose={() => setActErr(null)}>{err(actErr)}</Alert></div>}
      {loading ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? (
        <EmptyState title={t('market.empty')}><Link to="/dashboard/requests/new" className="btn-primary">{t('dash.newRequest')}</Link></EmptyState>
      ) : (
        <div className="space-y-3">
          {data.items.map((c: any) => (
            <article key={c.id} className="card flex flex-col gap-4 p-4 sm:flex-row">
              <div className="grid h-24 w-full shrink-0 place-items-center overflow-hidden rounded-xl bg-amber-50 text-amber-600 sm:w-32">
                {c.photo ? <img src={img(c.photo)} alt="" className="h-full w-full object-cover" /> : <Icon name="box" className="size-8" />}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2"><StatusBadge ns="status" value={c.status} /><StatusBadge ns="mod" value={c.moderation} /><span className="text-xs text-neutral-400">{cargoLabel(c.cargo_type, lang)}</span></div>
                <Link to={`/cargo/${c.id}`} className="block truncate font-black hover:text-brand-700">{c.title}</Link>
                <p className="text-sm text-neutral-600">{wName(c.pickup_wilaya)} ← {wName(c.dropoff_wilaya)} · {fmtWeight(c.weight_kg, lang)} · {fmtDate(c.pickup_date, lang)}{c.budget_dzd ? ` · ${fmtDZD(c.budget_dzd, lang)}` : ''}</p>
                {c.provider_name && <p className="text-sm"><Icon name="truck" className="me-1 inline size-4 text-brand-600" />{c.provider_name}</p>}
                {c.moderation === 'rejected' && c.moderation_note && <p className="text-xs font-bold text-red-600">{c.moderation_note}</p>}
              </div>
              <div className="flex flex-wrap items-start gap-2 sm:w-44 sm:flex-col sm:items-stretch">
                {c.status === 'open' && <Link className="btn-light !py-1.5" to={`/dashboard/requests/${c.id}/edit`}>{t('act.edit')}</Link>}
                {c.status === 'open' && c.moderation === 'approved' && <button className="btn-primary !py-1.5" onClick={() => setAssign(c)}>{t('act.assign')}</button>}
                {['assigned', 'in_transit'].includes(c.status) && <button className="btn-primary !py-1.5" onClick={() => act(`/cargo/${c.id}/confirm-delivery`)}>{t('act.confirmDelivery')}</button>}
                {c.status === 'delivered' && !c.reviewed && <button className="btn-primary !py-1.5" onClick={() => setReview(c)}><Icon name="star" className="size-4" />{t('act.review')}</button>}
                {c.status === 'delivered' && c.reviewed && <span className="chip bg-brand-50 text-brand-700">{t('review.done')}</span>}
                {['open', 'assigned'].includes(c.status) && <button className="btn-ghost !py-1.5 text-red-600" onClick={() => confirm(t('act.cancel') + '?') && act(`/cargo/${c.id}/cancel`)}>{t('act.cancel')}</button>}
              </div>
            </article>
          ))}
        </div>
      )}
      {assign && <AssignModal cargo={assign} onClose={() => setAssign(null)} onDone={() => { setAssign(null); reload(); }} />}
      {review && <ReviewModal cargo={review} onClose={() => setReview(null)} onDone={() => { setReview(null); reload(); }} />}
    </div>
  );
}

function AssignModal({ cargo, onClose, onDone }: { cargo: any; onClose: () => void; onDone: () => void }) {
  const { t, err } = useI18n();
  const { data, loading } = useAsync(() => api('/conversations'), []);
  const [error, setError] = useState<unknown>(null);
  const providers = (data?.items || []).filter((c: any) => c.provider_id === c.other_id);
  return (
    <Modal open title={t('assign.title')} onClose={onClose}>
      <p className="mb-3 text-sm text-neutral-600">{t('assign.d')}</p>
      {loading ? <PageLoader /> : !providers.length ? <Alert>{t('assign.none')}</Alert> : (
        <ul className="divide-y divide-neutral-100">
          {providers.map((c: any) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="font-bold">{c.other_name}</span>
              <button className="btn-primary !py-1.5" onClick={async () => {
                try { await api(`/cargo/${cargo.id}/assign`, { body: { provider_id: c.provider_id } }); onDone(); } catch (e) { setError(e); }
              }}>{t('act.assign')}</button>
            </li>
          ))}
        </ul>
      )}
      {!!error && <Alert kind="error">{err(error)}</Alert>}
    </Modal>
  );
}

function ReviewModal({ cargo, onClose, onDone }: { cargo: any; onClose: () => void; onDone: () => void }) {
  const { t, err } = useI18n();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal open title={t('review.title')} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        try { await api(`/cargo/${cargo.id}/review`, { body: { rating, comment } }); onDone(); } catch (e2) { setError(e2); }
      }}>
        <p className="font-bold">{cargo.provider_name}</p>
        <div className="flex gap-1" role="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} onClick={() => setRating(n)} aria-label={`${n}`} className={n <= rating ? 'text-amber-500' : 'text-neutral-300'}>
              <Icon name="star" className="size-8 fill-current" />
            </button>
          ))}
        </div>
        <Field label={t('review.comment')}><textarea className="input" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
        {!!error && <Alert kind="error">{err(error)}</Alert>}
        <button className="btn-primary">{t('act.send')}</button>
      </form>
    </Modal>
  );
}

// ═════════ Create / edit cargo request ═════════
const EMPTY = { title: '', description: '', cargo_type: '', weight_kg: '', length_m: '', width_m: '', height_m: '', pickup_wilaya: '', pickup_address: '',
  dropoff_wilaya: '', dropoff_address: '', pickup_date: '', flexible_date: false, budget_dzd: '', vehicle_type: '',
  pickup_lat: null as number | null, pickup_lng: null as number | null, dropoff_lat: null as number | null, dropoff_lng: null as number | null };

export function RequestForm() {
  const { id } = useParams();
  const { t, err } = useI18n();
  const { hasAccess } = useAuth();
  const { byCode } = useData();
  const nav = useNavigate();
  const [f, setF] = useState<any>(EMPTY);
  const [photos, setPhotos] = useState<any[]>([]);
  const [savedId, setSavedId] = useState<string | null>(id || null);
  const [target, setTarget] = useState<'pickup' | 'dropoff'>('pickup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));

  useEffect(() => {
    if (!id || !hasAccess) return;
    api(`/market/cargo/${id}`).then((r) => {
      const c = r.cargo;
      setF(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, c[k] ?? (typeof (EMPTY as any)[k] === 'boolean' ? false : (EMPTY as any)[k])])));
      setPhotos(c.photo_items || []);
    }).catch(setError).finally(() => setLoading(false));
  }, [id, hasAccess]);

  if (!hasAccess) return <><PageHead title={t('dash.newRequest')} /><Paywall /></>;
  if (loading) return <PageLoader />;
  const set = (k: string, v: unknown) => setF((s: any) => ({ ...s, [k]: v }));
  const pc = f.pickup_wilaya && byCode[f.pickup_wilaya];
  const center: [number, number] | null = target === 'pickup' && pc ? [pc.lat, pc.lng] : target === 'dropoff' && f.dropoff_wilaya && byCode[f.dropoff_wilaya] ? [byCode[f.dropoff_wilaya].lat, byCode[f.dropoff_wilaya].lng] : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null); setOk(false);
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== null));
    try {
      const r = savedId ? await api(`/cargo/${savedId}`, { method: 'PUT', body }) : await api('/cargo', { body });
      setSavedId(r.cargo.id); setOk(true);
      if (!savedId) nav(`/dashboard/requests/${r.cargo.id}/edit`, { replace: true });
    } catch (e2) { setError(e2); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <PageHead title={savedId ? t('act.edit') : t('dash.newRequest')} action={<Link to="/dashboard/requests" className="btn-light">{t('act.back')}</Link>} />
      <Alert kind="info">{t('form.reviewNote')}</Alert>
      <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={submit}>
        <Field label={t('form.title')} className="sm:col-span-2"><input className="input" required minLength={3} maxLength={140} value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label={t('form.cargoType')}><CargoSelect required value={f.cargo_type} onChange={(v) => set('cargo_type', v)} /></Field>
        <Field label={t('form.weight')}><input type="number" required min={1} max={100000} className="input" value={f.weight_kg} onChange={(e) => set('weight_kg', e.target.value)} /></Field>
        <div className="grid grid-cols-3 gap-3 sm:col-span-2">
          <Field label={t('form.length')}><input type="number" step="0.01" min={0} max={30} className="input" value={f.length_m} onChange={(e) => set('length_m', e.target.value)} /></Field>
          <Field label={t('form.width')}><input type="number" step="0.01" min={0} max={5} className="input" value={f.width_m} onChange={(e) => set('width_m', e.target.value)} /></Field>
          <Field label={t('form.height')}><input type="number" step="0.01" min={0} max={5} className="input" value={f.height_m} onChange={(e) => set('height_m', e.target.value)} /></Field>
        </div>
        <Field label={t('form.pickupWilaya')}><WilayaSelect required value={f.pickup_wilaya} onChange={(v) => set('pickup_wilaya', v)} /></Field>
        <Field label={t('form.dropoffWilaya')}><WilayaSelect required value={f.dropoff_wilaya} onChange={(v) => set('dropoff_wilaya', v)} /></Field>
        <Field label={t('form.pickupAddress')}><input className="input" maxLength={300} value={f.pickup_address} onChange={(e) => set('pickup_address', e.target.value)} /></Field>
        <Field label={t('form.dropoffAddress')}><input className="input" maxLength={300} value={f.dropoff_address} onChange={(e) => set('dropoff_address', e.target.value)} /></Field>
        <div className="space-y-2 sm:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="label !mb-0">{t('form.pickOnMap')}:</span>
            {(['pickup', 'dropoff'] as const).map((x) => (
              <button type="button" key={x} onClick={() => setTarget(x)} className={`chip !py-1 ${target === x ? 'bg-brand-900 text-white' : 'bg-neutral-100'}`}>
                {x === 'pickup' ? 'A · ' + t('form.pickupPoint') : 'B · ' + t('form.dropoffPoint')}{f[`${x}_lat`] ? ' ✓' : ''}
              </button>
            ))}
            <span className="text-xs text-neutral-500">{t('form.clickMap')}</span>
          </div>
          <LocationPicker center={center} target={target}
            pickup={f.pickup_lat ? [f.pickup_lat, f.pickup_lng] : null} dropoff={f.dropoff_lat ? [f.dropoff_lat, f.dropoff_lng] : null}
            onPick={(tg, lat, lng) => setF((s: any) => ({ ...s, [`${tg}_lat`]: lat, [`${tg}_lng`]: lng }))} />
        </div>
        <Field label={t('form.pickupDate')}><input type="date" required min={today()} className="input" value={f.pickup_date} onChange={(e) => set('pickup_date', e.target.value)} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-bold"><input type="checkbox" className="size-4 accent-brand-700" checked={f.flexible_date} onChange={(e) => set('flexible_date', e.target.checked)} />{t('cargo.flexible')}</label>
        <Field label={t('form.budget')}><input type="number" min={0} className="input" value={f.budget_dzd} onChange={(e) => set('budget_dzd', e.target.value)} /></Field>
        <Field label={t('form.vehiclePref')}><VehicleSelect value={f.vehicle_type || ''} onChange={(v) => set('vehicle_type', v)} /></Field>
        <Field label={t('form.description')} className="sm:col-span-2"><textarea className="input" rows={4} maxLength={2000} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        {!!error && <div className="sm:col-span-2"><Alert kind="error">{err(error)}</Alert></div>}
        {ok && <div className="sm:col-span-2"><Alert kind="success">{t('form.saved')}</Alert></div>}
        <div className="sm:col-span-2"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="size-4" />}{t('act.save')}</button></div>
      </form>
      {savedId && (
        <div className="card space-y-3 p-5">
          <h2 className="font-black">{t('act.photos')}</h2>
          <PhotoManager base={`/cargo/${savedId}`} photos={photos} onChange={setPhotos} />
        </div>
      )}
    </div>
  );
}

// ═════════ Favorites ═════════
export function Favorites() {
  const { t, lang } = useI18n();
  const { wName } = useData();
  const { hasAccess } = useAuth();
  const { data, error, loading, reload } = useAsync(() => (hasAccess ? api('/favorites') : Promise.resolve(null)), [hasAccess]);
  if (!hasAccess) return <><PageHead title={t('dash.favorites')} /><Paywall /></>;
  return (
    <div>
      <PageHead title={t('dash.favorites')} />
      {loading ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? <EmptyState icon="heart" title={t('fav.empty')}><Link className="btn-primary" to="/trucks">{t('nav.trucks')}</Link></EmptyState> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.items.map((p: any) => (
            <div key={p.provider_id} className="card flex items-center gap-4 p-4">
              <span className="grid size-12 place-items-center rounded-xl bg-brand-100 text-brand-800"><Icon name="truck" /></span>
              <div className="min-w-0 flex-1">
                <Link to={`/providers/${p.provider_id}`} className="block truncate font-black hover:text-brand-700">{p.business_name || p.full_name}</Link>
                <p className="text-xs text-neutral-500">{wName(p.wilaya_code)} · {p.active_offers} {t('fav.activeOffers')} · {fmtDate(p.created_at, lang)}</p>
                <Stars value={p.rating_avg} count={p.rating_count} />
              </div>
              <button className="btn-ghost !p-2 text-red-500" title={t('favorite.remove')} onClick={async () => { await api(`/favorites/${p.provider_id}`, { method: 'DELETE' }); reload(); }}>
                <Icon name="heart" className="size-5 fill-current" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
