import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, img } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useData, CARGO_TYPES, cargoLabel, vehicleLabel, fmtDate, fmtDZD, fmtWeight, today } from '../../lib/data';
import { Alert, EmptyState, ErrorBox, Field, Icon, Modal, PageLoader, Spinner, StatusBadge, VehicleSelect, WilayaSelect, useAsync } from '../../components/ui';
import { Paywall } from '../Auth';
import { PageHead } from './DashLayout';
import { PhotoManager } from './Customer';
import Market from '../Market';
import { ContactButton } from '../Details';

// ═════════ Vehicles ═════════
const EMPTY_V = { vehicle_type: '', brand: '', model: '', year: '', plate_number: '', capacity_kg: '', volume_m3: '', has_refrigeration: false, is_active: true };

export function Trucks() {
  const { t, lang, err } = useI18n();
  const { hasAccess } = useAuth();
  const { data, error, loading, reload } = useAsync(() => (hasAccess ? api('/vehicles') : Promise.resolve(null)), [hasAccess]);
  const [edit, setEdit] = useState<any>(null);
  const [actErr, setActErr] = useState<unknown>(null);
  if (!hasAccess) return <><PageHead title={t('dash.trucks')} /><Paywall /></>;
  return (
    <div>
      <PageHead title={t('dash.trucks')} action={<button className="btn-primary" onClick={() => setEdit({ ...EMPTY_V })}><Icon name="plus" className="size-4" />{t('act.create')}</button>} />
      {!!actErr && <div className="mb-3"><Alert kind="error" onClose={() => setActErr(null)}>{err(actErr)}</Alert></div>}
      {loading ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? (
        <EmptyState icon="truck" title={t('form.noVehicles')}><button className="btn-primary" onClick={() => setEdit({ ...EMPTY_V })}>{t('act.create')}</button></EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.items.map((v: any) => (
            <article key={v.id} className="card overflow-hidden">
              <div className="grid h-40 place-items-center bg-brand-50 text-brand-700">
                {v.photos[0] ? <img src={img(v.photos[0].path)} alt="" className="h-full w-full object-cover" /> : <Icon name="truck" className="size-12" />}
              </div>
              <div className="space-y-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-black">{vehicleLabel(v.vehicle_type, lang)}</p>
                  {!v.is_active && <span className="chip bg-neutral-200 text-neutral-600">{t('status.cancelled')}</span>}
                </div>
                <p className="text-sm text-neutral-600">{[v.brand, v.model, v.year].filter(Boolean).join(' ')} · {fmtWeight(v.capacity_kg, lang)}{v.has_refrigeration ? ` · ${t('form.refrigerated')}` : ''}</p>
                {v.plate_number && <p className="text-xs text-neutral-400" dir="ltr">{v.plate_number}</p>}
                <div className="flex gap-2 pt-1">
                  <button className="btn-light !py-1.5" onClick={() => setEdit(v)}>{t('act.edit')}</button>
                  <button className="btn-ghost !py-1.5 text-red-600" onClick={async () => {
                    if (!confirm(t('act.delete') + '?')) return;
                    try { await api(`/vehicles/${v.id}`, { method: 'DELETE' }); reload(); } catch (e) { setActErr(e); }
                  }}>{t('act.delete')}</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {edit && <VehicleModal v={edit} onClose={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function VehicleModal({ v, onClose }: { v: any; onClose: () => void }) {
  const { t, err } = useI18n();
  const [f, setF] = useState<any>(Object.fromEntries(Object.keys(EMPTY_V).map((k) => [k, v[k] ?? (EMPTY_V as any)[k]])));
  const [id, setId] = useState<string | null>(v.id || null);
  const [photos, setPhotos] = useState<any[]>(v.photos || []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const set = (k: string, val: unknown) => setF((s: any) => ({ ...s, [k]: val }));
  return (
    <Modal open wide title={id ? t('act.edit') : t('act.create')} onClose={onClose}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setMsg(null);
        const body = Object.fromEntries(Object.entries(f).filter(([, x]) => x !== ''));
        try {
          const r = id ? await api(`/vehicles/${id}`, { method: 'PUT', body }) : await api('/vehicles', { body });
          setId(r.vehicle.id); setMsg({ kind: 'success', text: t('form.saved') });
        } catch (e2) { setMsg({ kind: 'error', text: err(e2) }); } finally { setBusy(false); }
      }}>
        <Field label={t('form.vehicleType')}><VehicleSelect required value={f.vehicle_type} onChange={(x) => set('vehicle_type', x)} /></Field>
        <Field label={t('form.capacity')}><input type="number" required min={50} max={100000} className="input" value={f.capacity_kg} onChange={(e) => set('capacity_kg', e.target.value)} /></Field>
        <Field label={t('form.brand')}><input className="input" maxLength={60} value={f.brand || ''} onChange={(e) => set('brand', e.target.value)} /></Field>
        <Field label={t('form.model')}><input className="input" maxLength={60} value={f.model || ''} onChange={(e) => set('model', e.target.value)} /></Field>
        <Field label={t('form.year')}><input type="number" min={1960} max={2100} className="input" value={f.year || ''} onChange={(e) => set('year', e.target.value)} /></Field>
        <Field label={t('form.plate')}><input className="input" maxLength={20} dir="ltr" value={f.plate_number || ''} onChange={(e) => set('plate_number', e.target.value)} /></Field>
        <Field label={t('form.volume')}><input type="number" step="0.1" min={0} max={500} className="input" value={f.volume_m3 || ''} onChange={(e) => set('volume_m3', e.target.value)} /></Field>
        <div className="flex flex-col justify-end gap-2 pb-1 text-sm font-bold">
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-brand-700" checked={f.has_refrigeration} onChange={(e) => set('has_refrigeration', e.target.checked)} />{t('form.refrigerated')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-brand-700" checked={f.is_active} onChange={(e) => set('is_active', e.target.checked)} />{t('form.activeVehicle')}</label>
        </div>
        {msg && <div className="sm:col-span-2"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
        <div className="sm:col-span-2"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="size-4" />}{t('act.save')}</button></div>
      </form>
      {id && <div className="mt-5 space-y-2 border-t border-neutral-100 pt-4"><h3 className="font-black">{t('act.photos')}</h3><PhotoManager base={`/vehicles/${id}`} photos={photos} onChange={setPhotos} /></div>}
    </Modal>
  );
}

// ═════════ Offers ═════════
export function MyOffers() {
  const { t, lang, err } = useI18n();
  const { wName } = useData();
  const { hasAccess } = useAuth();
  const { data, error, loading, reload } = useAsync(() => (hasAccess ? api('/offers/mine') : Promise.resolve(null)), [hasAccess]);
  const [actErr, setActErr] = useState<unknown>(null);
  if (!hasAccess) return <><PageHead title={t('dash.offers')} /><Paywall /></>;
  const setStatus = async (id: string, status: string) => {
    try { await api(`/offers/${id}/status`, { body: { status } }); reload(); } catch (e) { setActErr(e); }
  };
  return (
    <div>
      <PageHead title={t('dash.offers')} action={<Link to="/dashboard/offers/new" className="btn-primary"><Icon name="plus" className="size-4" />{t('dash.newOffer')}</Link>} />
      {!!actErr && <div className="mb-3"><Alert kind="error" onClose={() => setActErr(null)}>{err(actErr)}</Alert></div>}
      {loading ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? (
        <EmptyState icon="route" title={t('market.empty')}><Link to="/dashboard/offers/new" className="btn-primary">{t('dash.newOffer')}</Link></EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-x">
            <thead><tr><th>{t('form.title')}</th><th>{t('form.from')}</th><th>{t('form.availableFrom')}</th><th>{t('offer.capacity')}</th><th>{t('offer.price')}</th><th>{t('common.status')}</th><th>{t('common.actions')}</th></tr></thead>
            <tbody>
              {data.items.map((o: any) => (
                <tr key={o.id}>
                  <td><Link className="font-bold hover:text-brand-700" to={`/trucks/${o.id}`}>{o.title}</Link><p className="text-xs text-neutral-400">{vehicleLabel(o.vehicle_type, lang)}</p>
                    {o.moderation === 'rejected' && o.moderation_note && <p className="text-xs font-bold text-red-600">{o.moderation_note}</p>}</td>
                  <td className="whitespace-nowrap">{wName(o.from_wilaya)} ← {o.to_wilaya ? wName(o.to_wilaya) : t('anywhere')}</td>
                  <td className="whitespace-nowrap">{fmtDate(o.available_from, lang)} – {fmtDate(o.available_to, lang)}</td>
                  <td>{fmtWeight(o.available_capacity_kg, lang)}</td>
                  <td className="whitespace-nowrap">{o.price_dzd != null ? fmtDZD(o.price_dzd, lang) : t('offer.negotiable')}</td>
                  <td><div className="flex flex-col gap-1"><StatusBadge ns="status" value={o.status} /><StatusBadge ns="mod" value={o.moderation} /></div></td>
                  <td className="whitespace-nowrap">
                    {o.status === 'active' && <Link className="btn-ghost !py-1 text-xs" to={`/dashboard/offers/${o.id}/edit`}>{t('act.edit')}</Link>}
                    {o.status === 'active' && <button className="btn-ghost !py-1 text-xs" onClick={() => setStatus(o.id, 'booked')}>{t('act.markBooked')}</button>}
                    {o.status === 'booked' && <button className="btn-ghost !py-1 text-xs" onClick={() => setStatus(o.id, 'active')}>{t('act.reactivate')}</button>}
                    {['active', 'booked'].includes(o.status) && <button className="btn-ghost !py-1 text-xs text-red-600" onClick={() => confirm(t('act.cancel') + '?') && setStatus(o.id, 'cancelled')}>{t('act.cancel')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const EMPTY_O = { vehicle_id: '', title: '', description: '', from_wilaya: '', to_wilaya: '', via_wilayas: [] as number[], available_from: '', available_to: '',
  available_capacity_kg: '', price_dzd: '', price_unit: 'trip', accepted_cargo: [] as string[] };

export function OfferForm() {
  const { id } = useParams();
  const { t, lang, err } = useI18n();
  const { hasAccess } = useAuth();
  const nav = useNavigate();
  const vehicles = useAsync(() => (hasAccess ? api('/vehicles') : Promise.resolve({ items: [] })), [hasAccess]);
  const [f, setF] = useState<any>(EMPTY_O);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [via, setVia] = useState<number | ''>('');
  useEffect(() => {
    if (!id || !hasAccess) return;
    api(`/market/offers/${id}`).then((r) => setF(Object.fromEntries(Object.keys(EMPTY_O).map((k) => [k, r.offer[k] ?? (EMPTY_O as any)[k]]))))
      .catch(setError).finally(() => setLoading(false));
  }, [id, hasAccess]);
  if (!hasAccess) return <><PageHead title={t('dash.newOffer')} /><Paywall /></>;
  if (loading || vehicles.loading) return <PageLoader />;
  const set = (k: string, v: unknown) => setF((s: any) => ({ ...s, [k]: v }));
  const active = (vehicles.data?.items || []).filter((v: any) => v.is_active);
  if (!active.length) return <><PageHead title={t('dash.newOffer')} /><EmptyState icon="truck" title={t('form.noVehicles')}><Link className="btn-primary" to="/dashboard/trucks">{t('dash.trucks')}</Link></EmptyState></>;

  return (
    <div className="space-y-5">
      <PageHead title={id ? t('act.edit') : t('dash.newOffer')} action={<Link to="/dashboard/offers" className="btn-light">{t('act.back')}</Link>} />
      <Alert kind="info">{t('form.reviewNote')}</Alert>
      <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== null));
        try { await (id ? api(`/offers/${id}`, { method: 'PUT', body }) : api('/offers', { body })); nav('/dashboard/offers'); }
        catch (e2) { setError(e2); } finally { setBusy(false); }
      }}>
        <Field label={t('form.vehicle')} className="sm:col-span-2">
          <select className="input" required value={f.vehicle_id} onChange={(e) => {
            const v = active.find((x: any) => x.id === e.target.value);
            setF((s: any) => ({ ...s, vehicle_id: e.target.value, available_capacity_kg: s.available_capacity_kg || v?.capacity_kg || '' }));
          }}>
            <option value="">—</option>
            {active.map((v: any) => <option key={v.id} value={v.id}>{vehicleLabel(v.vehicle_type, lang)} · {[v.brand, v.model].filter(Boolean).join(' ')} · {fmtWeight(v.capacity_kg, lang)}</option>)}
          </select>
        </Field>
        <Field label={t('form.title')} className="sm:col-span-2"><input className="input" required minLength={3} maxLength={140} value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label={t('form.from')}><WilayaSelect required value={f.from_wilaya} onChange={(v) => set('from_wilaya', v)} /></Field>
        <Field label={t('form.to')}><WilayaSelect value={f.to_wilaya} onChange={(v) => set('to_wilaya', v)} placeholder={t('form.anyDest')} /></Field>
        <Field label={t('form.via')} className="sm:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            {f.via_wilayas.map((w: number) => <button type="button" key={w} className="chip bg-brand-100 text-brand-800" onClick={() => set('via_wilayas', f.via_wilayas.filter((x: number) => x !== w))}>{w} ✕</button>)}
            <div className="w-56"><WilayaSelect value={via} onChange={(v) => { if (v && !f.via_wilayas.includes(v) && f.via_wilayas.length < 10) set('via_wilayas', [...f.via_wilayas, v]); setVia(''); }} placeholder="+" /></div>
          </div>
        </Field>
        <Field label={t('form.availableFrom')}><input type="date" required min={today()} className="input" value={f.available_from} onChange={(e) => set('available_from', e.target.value)} /></Field>
        <Field label={t('form.availableTo')}><input type="date" required min={f.available_from || today()} className="input" value={f.available_to} onChange={(e) => set('available_to', e.target.value)} /></Field>
        <Field label={t('form.availableCapacity')}><input type="number" required min={50} className="input" value={f.available_capacity_kg} onChange={(e) => set('available_capacity_kg', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('form.price')}><input type="number" min={0} className="input" disabled={f.price_unit === 'negotiable'} value={f.price_unit === 'negotiable' ? '' : f.price_dzd ?? ''} onChange={(e) => set('price_dzd', e.target.value)} /></Field>
          <Field label={t('form.priceUnit')}>
            <select className="input" value={f.price_unit} onChange={(e) => setF((s: any) => ({ ...s, price_unit: e.target.value, price_dzd: e.target.value === 'negotiable' ? '' : s.price_dzd }))}>
              {['trip', 'km', 'ton', 'negotiable'].map((u) => <option key={u} value={u}>{t(`unit.${u}` as any)}</option>)}
            </select>
          </Field>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="label">{t('form.acceptedCargo')}</legend>
          <div className="flex flex-wrap gap-2">
            {CARGO_TYPES.map((c) => {
              const on = f.accepted_cargo.includes(c);
              return <button type="button" key={c} onClick={() => set('accepted_cargo', on ? f.accepted_cargo.filter((x: string) => x !== c) : [...f.accepted_cargo, c])}
                className={`chip !py-1 ${on ? 'bg-brand-700 text-white' : 'bg-neutral-100 text-neutral-700'}`}>{cargoLabel(c, lang)}</button>;
            })}
          </div>
        </fieldset>
        <Field label={t('form.description')} className="sm:col-span-2"><textarea className="input" rows={4} maxLength={2000} value={f.description || ''} onChange={(e) => set('description', e.target.value)} /></Field>
        {!!error && <div className="sm:col-span-2"><Alert kind="error">{err(error)}</Alert></div>}
        <div className="sm:col-span-2"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="size-4" />}{t('act.save')}</button></div>
      </form>
    </div>
  );
}

// ═════════ Available cargo (marketplace view inside the dashboard) ═════════
export function AvailableCargo() {
  const { hasAccess } = useAuth();
  const { t } = useI18n();
  if (!hasAccess) return <><PageHead title={t('dash.availableCargo')} /><Paywall /></>;
  return <div className="-mx-4 -my-8 sm:-mx-6 lg:-mx-8"><Market kind="cargo" /></div>;
}

// ═════════ Deliveries ═════════
export function Deliveries() {
  const { t, lang, err } = useI18n();
  const { wName } = useData();
  const { hasAccess } = useAuth();
  const [params, setParams] = useSearchParams();
  const scope = params.get('scope') || 'active';
  const { data, error, loading, reload } = useAsync(() => (hasAccess ? api(`/deliveries?scope=${scope}`) : Promise.resolve(null)), [scope, hasAccess]);
  const [actErr, setActErr] = useState<unknown>(null);
  const [view, setView] = useState<any>(null);
  if (!hasAccess) return <><PageHead title={t('dash.deliveries')} /><Paywall /></>;
  const setStatus = async (id: string, status: string) => {
    try { await api(`/deliveries/${id}/status`, { body: { status } }); reload(); } catch (e) { setActErr(e); }
  };
  return (
    <div>
      <PageHead title={t('dash.deliveries')} />
      <div className="mb-4 flex gap-2">
        {[['active', t('dash.activeDeliveries')], ['completed', t('dash.completed')], ['all', t('dash.all')]].map(([v, l]) => (
          <button key={v} onClick={() => setParams({ scope: v })} className={`rounded-full px-4 py-1.5 text-sm font-bold ${scope === v ? 'bg-brand-900 text-white' : 'bg-white text-neutral-600 ring-1 ring-black/10'}`}>{l}</button>
        ))}
      </div>
      {!!actErr && <div className="mb-3"><Alert kind="error" onClose={() => setActErr(null)}>{err(actErr)}</Alert></div>}
      {loading ? <PageLoader /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data.items.length ? <EmptyState icon="check" title={t('market.empty')}><Link to="/dashboard/available-cargo" className="btn-primary">{t('dash.availableCargo')}</Link></EmptyState> : (
        <div className="space-y-3">
          {data.items.map((c: any) => (
            <article key={c.id} className="card flex flex-wrap items-center gap-4 p-4">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2"><StatusBadge ns="status" value={c.status} /><span className="text-xs text-neutral-400">{cargoLabel(c.cargo_type, lang)}</span></div>
                <p className="font-black">{c.title}</p>
                <p className="text-sm text-neutral-600">{wName(c.pickup_wilaya)} ← {wName(c.dropoff_wilaya)} · {fmtWeight(c.weight_kg, lang)} · {fmtDate(c.pickup_date, lang)}</p>
                <p className="text-sm"><Icon name="user" className="me-1 inline size-4 text-brand-600" />{c.customer_name} · <a href={`tel:${c.customer_phone}`} dir="ltr">{c.customer_phone}</a></p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-ghost !py-1.5" onClick={() => setView(c)}>{t('act.view')}</button>
                <ContactButton otherId={c.customer_id} cargoId={c.id} className="btn-light !py-1.5" />
                {c.status === 'assigned' && <button className="btn-dark !py-1.5" onClick={() => setStatus(c.id, 'in_transit')}>{t('act.startTransit')}</button>}
                {['assigned', 'in_transit'].includes(c.status) && <button className="btn-primary !py-1.5" onClick={() => setStatus(c.id, 'delivered')}>{t('act.markDelivered')}</button>}
              </div>
            </article>
          ))}
        </div>
      )}
      {view && (
        <Modal open title={view.title} onClose={() => setView(null)}>
          <dl className="grid gap-2 text-sm">
            {[[t('cargo.pickup'), `${wName(view.pickup_wilaya)} ${view.pickup_address || ''}`], [t('cargo.dropoff'), `${wName(view.dropoff_wilaya)} ${view.dropoff_address || ''}`],
              [t('cargo.date'), fmtDate(view.pickup_date, lang)], [t('cargo.weight'), fmtWeight(view.weight_kg, lang)], [t('cargo.budget'), view.budget_dzd ? fmtDZD(view.budget_dzd, lang) : '—'],
              [t('form.description'), view.description || '—']].map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-neutral-100 pb-2"><dt className="text-neutral-500">{k}</dt><dd className="text-end font-bold">{v}</dd></div>)}
          </dl>
        </Modal>
      )}
    </div>
  );
}
