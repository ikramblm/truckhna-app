import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { Alert, CargoSelect, EmptyState, ErrorBox, Icon, PageLoader, Pagination, VehicleSelect, WilayaSelect } from '../components/ui';
import { CargoCard, OfferCard, useMapItems } from '../components/Listings';
import { MarketMap } from '../components/MapView';

type Kind = 'trucks' | 'cargo';
const FILTER_KEYS = ['from', 'to', 'cargo_type', 'vehicle_type', 'date', 'min_capacity', 'max_weight', 'max_price', 'q', 'sort'] as const;

/** Search form shared by the homepage hero and the marketplace pages. */
export function SearchPanel({ kind, initial, onSearch, showKindSwitch, compact }: {
  kind: Kind; initial?: Record<string, string>; onSearch: (kind: Kind, f: Record<string, string>) => void; showKindSwitch?: boolean; compact?: boolean;
}) {
  const { t } = useI18n();
  const { hasAccess } = useAuth();
  const [k, setK] = useState<Kind>(kind);
  const [f, setF] = useState<Record<string, string>>(initial || {});
  const [more, setMore] = useState(Boolean(initial && (initial.vehicle_type || initial.min_capacity || initial.max_weight || initial.q || initial.sort)));
  useEffect(() => { setF(initial || {}); }, [JSON.stringify(initial)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setK(kind), [kind]);
  const set = (key: string, v: string | number) => setF((s) => ({ ...s, [key]: String(v ?? '') }));

  return (
    <form className="card p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); onSearch(k, f); }}>
      {showKindSwitch && (
        <div className="mb-4 flex items-center gap-2">
          <span className="text-sm font-bold text-neutral-500">{t('search.searchIn')}:</span>
          <div className="inline-flex rounded-xl bg-neutral-100 p-1">
            {(['trucks', 'cargo'] as Kind[]).map((x) => (
              <button type="button" key={x} onClick={() => setK(x)}
                className={`rounded-lg px-3 py-1.5 text-sm font-bold ${k === x ? 'bg-white text-brand-800 shadow' : 'text-neutral-600'}`}>
                {x === 'trucks' ? t('nav.trucks') : t('nav.cargo')}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={`grid gap-3 ${compact ? 'sm:grid-cols-2 lg:grid-cols-5' : 'sm:grid-cols-2 lg:grid-cols-5'}`}>
        <label><span className="label">{t('search.from')}</span><WilayaSelect value={f.from || ''} onChange={(v) => set('from', v)} placeholder={t('any')} /></label>
        <label><span className="label">{t('search.to')}</span><WilayaSelect value={f.to || ''} onChange={(v) => set('to', v)} placeholder={t('any')} /></label>
        <label><span className="label">{t('search.cargoType')}</span><CargoSelect value={f.cargo_type || ''} onChange={(v) => set('cargo_type', v)} placeholder={t('any')} /></label>
        <label><span className="label">{t('search.date')}</span><input type="date" className="input" value={f.date || ''} onChange={(e) => set('date', e.target.value)} /></label>
        <div className="flex items-end gap-2">
          <button type="submit" className="btn-primary flex-1 !py-2.5"><Icon name="search" className="size-4" />{t('search.submit')}</button>
          <button type="button" className={`btn-light !p-2.5 ${more ? '!bg-brand-50' : ''}`} onClick={() => setMore(!more)} title={more ? t('search.less') : t('search.more')} aria-expanded={more}>
            <Icon name="filter" className="size-4" />
          </button>
        </div>
      </div>
      {more && (
        <div className="mt-3 grid gap-3 border-t border-neutral-100 pt-3 sm:grid-cols-2 lg:grid-cols-5">
          <label><span className="label">{t('search.vehicle')}</span><VehicleSelect value={f.vehicle_type || ''} onChange={(v) => set('vehicle_type', v)} placeholder={t('any')} /></label>
          {k === 'trucks'
            ? <label><span className="label">{t('search.minCapacity')}</span><input type="number" min={0} className="input" value={f.min_capacity || ''} onChange={(e) => set('min_capacity', e.target.value)} /></label>
            : <label><span className="label">{t('search.maxWeight')}</span><input type="number" min={0} className="input" value={f.max_weight || ''} onChange={(e) => set('max_weight', e.target.value)} /></label>}
          <label><span className="label">{t('search.keyword')}</span><input className="input" value={f.q || ''} disabled={!hasAccess} onChange={(e) => set('q', e.target.value)} title={!hasAccess ? t('market.locked') : ''} /></label>
          <label><span className="label">{t('search.sort')}</span>
            <select className="input" value={f.sort || ''} onChange={(e) => set('sort', e.target.value)}>
              <option value="">{t('sort.newest')}</option>
              <option value="date">{t('sort.date')}</option>
              {k === 'trucks' ? <><option value="price">{t('sort.price')}</option><option value="capacity">{t('sort.capacity')}</option></>
                : <><option value="weight">{t('sort.weight')}</option><option value="budget">{t('sort.budget')}</option></>}
            </select>
          </label>
          <div className="flex items-end"><button type="button" className="btn-ghost w-full" onClick={() => { setF({}); onSearch(k, {}); }}>{t('search.reset')}</button></div>
        </div>
      )}
    </form>
  );
}

export default function Market({ kind }: { kind: Kind }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'map' ? 'map' : 'list';
  const page = Number(params.get('page') || 1);
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || '']).filter(([, v]) => v)), [params]);
  const [state, setState] = useState<{ loading: boolean; error: unknown; data: any }>({ loading: true, error: null, data: null });
  const toMap = useMapItems();
  const { hasAccess } = useAuth();

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    const pageSize = view === 'map' ? 50 : 12;
    api(`/market/${kind === 'trucks' ? 'offers' : 'cargo'}${qs({ ...filters, page: view === 'map' ? 1 : page, pageSize })}`, { signal: ctrl.signal })
      .then((data) => setState({ loading: false, error: null, data }))
      .catch((error) => { if (error.name !== 'AbortError') setState({ loading: false, error, data: null }); });
    return () => ctrl.abort();
  }, [kind, filters, page, view, hasAccess]);

  const go = (k: Kind, f: Record<string, string>) => {
    const target = `/${k}${qs({ ...f, view: view === 'map' ? 'map' : undefined })}`;
    if (k !== kind) nav(target); else setParams(new URLSearchParams(qs({ ...f, view: view === 'map' ? 'map' : undefined }).slice(1)));
  };
  const setView = (v: 'list' | 'map') => { const p = new URLSearchParams(params); if (v === 'map') p.set('view', 'map'); else p.delete('view'); p.delete('page'); setParams(p); };
  const setPage = (n: number) => { const p = new URLSearchParams(params); p.set('page', String(n)); setParams(p); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const d = state.data;

  return (
    <div className="container-x space-y-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-ink sm:text-3xl">{kind === 'trucks' ? t('market.trucks') : t('market.cargo')}</h1>
          {d && <p className="mt-1 text-sm font-semibold text-neutral-500">{d.total} {t('market.results')}</p>}
        </div>
        <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-black/10">
          {(['list', 'map'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${view === v ? 'bg-brand-900 text-white' : 'text-neutral-600'}`}>
              <Icon name={v} className="size-4" />{t(`market.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <SearchPanel kind={kind} initial={filters} onSearch={go} showKindSwitch />
      {d && !d.full && (
        <Alert kind="warning">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{t('market.preview')}</span>
            <Link to="/subscribe" className="btn-primary !py-1.5">{t('market.subscribeCta')}</Link>
          </div>
        </Alert>
      )}
      {state.error ? <ErrorBox error={state.error} /> : state.loading && !d ? <PageLoader /> : d && (
        view === 'map' ? (
          <MarketMap items={toMap(kind === 'trucks' ? 'truck' : 'cargo', d.items, d.full)} height={560} />
        ) : d.items.length === 0 ? (
          <EmptyState icon={kind === 'trucks' ? 'truck' : 'box'} title={t('market.empty')} />
        ) : (
          <div className={`transition-opacity ${state.loading ? 'opacity-50' : ''}`}>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {d.items.map((x: any) => kind === 'trucks' ? <OfferCard key={x.id} o={x} full={d.full} /> : <CargoCard key={x.id} c={x} full={d.full} />)}
            </div>
            <Pagination page={d.page} pages={d.pages} onPage={setPage} />
          </div>
        )
      )}
    </div>
  );
}
