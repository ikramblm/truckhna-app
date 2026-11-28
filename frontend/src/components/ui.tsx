import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n, type TKey } from '../lib/i18n';
import { useData, VEHICLE_TYPES, CARGO_TYPES, vehicleLabel, cargoLabel } from '../lib/data';

// ─── Icons (inline, stroke-based) ───
const paths: Record<string, string> = {
  truck: 'M3 6h11v9H3zM14 9h4l3 3v3h-7M7.5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  box: 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  filter: 'M3 5h18l-7 8v6l-4 2v-8L3 5z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  chat: 'M4 5h16v11H8l-4 4V5z',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2zM10 21h4',
  card: 'M3 6h18v12H3zM3 10h18M7 15h4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  heart: 'M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3z',
  shield: 'M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3zM9 12l2 2 4-4',
  check: 'M5 12l5 5L20 7',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  home: 'M3 11 12 4l9 7v9H3zM9 20v-6h6v6',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-5-6',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 1 1 8 0v4',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 15V9a4 4 0 0 1 4-4h6M18 9v6a4 4 0 0 1-4 4H8',
  doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  camera: 'M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  upload: 'M12 16V4M6 10l6-6 6 6M4 20h16',
  logout: 'M15 4h4v16h-4M10 16l-4-4 4-4M6 12h11',
};
export function Icon({ name, className = 'size-5' }: { name: keyof typeof paths | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={paths[name] || ''} />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" dir="ltr">
      <span className={`grid size-9 place-items-center rounded-xl ${light ? 'bg-white text-brand-900' : 'bg-brand-900 text-white'}`}>
        <Icon name="truck" className="size-5" />
      </span>
      <span className={`text-xl font-black tracking-tight ${light ? 'text-white' : 'text-ink'}`}>
        TRUCK<span className={light ? 'text-brand-300' : 'text-brand-600'}>hna</span>
      </span>
    </span>
  );
}

export function Spinner({ className = 'size-5' }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} role="status" aria-label="loading" />;
}

export function PageLoader() {
  const { t } = useI18n();
  return <div className="flex items-center justify-center gap-3 py-20 text-brand-700"><Spinner /> <span className="text-sm font-semibold">{t('common.loading')}</span></div>;
}

export function Alert({ kind = 'info', children, onClose }: { kind?: 'info' | 'error' | 'success' | 'warning'; children: ReactNode; onClose?: () => void }) {
  const styles = {
    info: 'bg-sky-50 text-sky-900 ring-sky-200', error: 'bg-red-50 text-red-800 ring-red-200',
    success: 'bg-brand-50 text-brand-900 ring-brand-200', warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm font-semibold ring-1 ${styles}`}>
      <div className="flex-1">{children}</div>
      {onClose && <button onClick={onClose} className="opacity-60 hover:opacity-100" aria-label="close"><Icon name="x" className="size-4" /></button>}
    </div>
  );
}

export function EmptyState({ icon = 'box', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon name={icon} className="size-6" /></span>
      <p className="font-bold text-neutral-700">{title}</p>
      {children}
    </div>
  );
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const { t } = useI18n();
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-center gap-2 pt-4" aria-label="pagination">
      <button className="btn-light" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t('common.prev')}</button>
      <span className="text-sm font-semibold text-neutral-600">{t('common.page')} {page} {t('common.of')} {pages}</span>
      <button className="btn-light" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t('common.next')}</button>
    </nav>
  );
}

export function Modal({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl outline-none sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button className="btn-ghost !p-2" onClick={onClose} aria-label="close"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const BADGE: Record<string, string> = {
  open: 'bg-sky-100 text-sky-800', assigned: 'bg-violet-100 text-violet-800', in_transit: 'bg-amber-100 text-amber-800',
  delivered: 'bg-brand-100 text-brand-800', cancelled: 'bg-neutral-200 text-neutral-600', active: 'bg-brand-100 text-brand-800',
  booked: 'bg-violet-100 text-violet-800', expired: 'bg-neutral-200 text-neutral-600', pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-brand-100 text-brand-800', rejected: 'bg-red-100 text-red-700', paid: 'bg-brand-100 text-brand-800',
  awaiting_review: 'bg-amber-100 text-amber-800', failed: 'bg-red-100 text-red-700', suspended: 'bg-red-100 text-red-700',
  in_review: 'bg-amber-100 text-amber-800', resolved: 'bg-brand-100 text-brand-800', dismissed: 'bg-neutral-200 text-neutral-600',
};
export function Badge({ value, label }: { value: string; label?: string }) {
  return <span className={`chip ${BADGE[value] || 'bg-neutral-100 text-neutral-700'}`}>{label || value}</span>;
}
export function StatusBadge({ value, ns }: { value: string; ns: 'status' | 'mod' | 'pay.status' }) {
  const { t } = useI18n();
  return <Badge value={value} label={t(`${ns}.${value}` as TKey)} />;
}

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}

export function WilayaSelect({ value, onChange, placeholder, required, className = 'input', name, id }: {
  value: number | string | '' | null | undefined; onChange: (v: number | '') => void; placeholder?: string; required?: boolean; className?: string; name?: string; id?: string;
}) {
  const { wilayas } = useData();
  const { lang } = useI18n();
  return (
    <select id={id} name={name} className={className} value={value ?? ''} required={required} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}>
      <option value="">{placeholder ?? '—'}</option>
      {wilayas.map((w) => <option key={w.code} value={w.code}>{String(w.code).padStart(2, '0')} - {lang === 'ar' ? w.name_ar : w.name_fr}</option>)}
    </select>
  );
}

export function VehicleSelect({ value, onChange, placeholder, required }: { value: string; onChange: (v: string) => void; placeholder?: string; required?: boolean }) {
  const { lang } = useI18n();
  return (
    <select className="input" value={value} required={required} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder ?? '—'}</option>
      {VEHICLE_TYPES.map((v) => <option key={v} value={v}>{vehicleLabel(v, lang)}</option>)}
    </select>
  );
}

export function CargoSelect({ value, onChange, placeholder, required }: { value: string; onChange: (v: string) => void; placeholder?: string; required?: boolean }) {
  const { lang } = useI18n();
  return (
    <select className="input" value={value} required={required} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder ?? '—'}</option>
      {CARGO_TYPES.map((v) => <option key={v} value={v}>{cargoLabel(v, lang)}</option>)}
    </select>
  );
}

export function Stars({ value, count }: { value: number; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-amber-500" title={`${value}/5`}>
      <Icon name="star" className="size-4 fill-current" />
      <span className="text-xs font-bold text-neutral-700">{Number(value || 0).toFixed(1)}{count !== undefined && <span className="text-neutral-400"> ({count})</span>}</span>
    </span>
  );
}

/** Small async-data hook with loading / error / reload. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  // Which `run` the current data belongs to: when deps change, report loading until fresh data arrives
  const [loadedFor, setLoadedFor] = useState<unknown>(null);
  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    return run()
      .then((d) => { setData(d); return d; })
      .catch((e) => { setError(e); return null; })
      .finally(() => { setLoading(false); setLoadedFor(() => run); });
  }, [run]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading: loading || loadedFor !== run, reload, setData };
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { err, t } = useI18n();
  return (
    <Alert kind="error">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{err(error)}</span>
        {onRetry && <button className="btn-light !py-1" onClick={onRetry}>{t('act.retry')}</button>}
      </div>
    </Alert>
  );
}
