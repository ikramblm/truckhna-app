import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useData, vehicleLabel, cargoLabel, fmtDate, fmtDZD, fmtWeight } from '../lib/data';
import { img } from '../lib/api';
import { Icon, Stars } from './ui';
import type { MapItem } from './MapView';

export type Offer = any;
export type Cargo = any;

const TRUCK_FALLBACK = 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=800&q=60';
const CARGO_FALLBACK = 'https://images.unsplash.com/photo-1566576721346-d4a3b4eaeb55?auto=format&fit=crop&w=800&q=60';

function Route({ from, to }: { from: number; to?: number | null }) {
  const { byCode } = useData();
  const { t, pick } = useI18n();
  const wName = (c: number) => (byCode[c] ? pick(byCode[c].name_ar, byCode[c].name_fr) : String(c));
  return (
    <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
      <Icon name="pin" className="size-4 shrink-0 text-brand-600" />
      <span className="truncate">{wName(from)}</span>
      <Icon name="arrow" className="size-4 shrink-0 text-neutral-400 rtl:rotate-180" />
      <span className="truncate">{to ? wName(to) : t('anywhere')}</span>
    </div>
  );
}

function Photo({ src, fallback, alt }: { src?: string | null; fallback: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <img src={!src || broken ? fallback : img(src)} onError={() => setBroken(true)} alt={alt} loading="lazy"
      className="h-40 w-full object-cover transition duration-500 group-hover:scale-105" />
  );
}

export function OfferCard({ o, full }: { o: Offer; full: boolean }) {
  const { t, lang } = useI18n();
  return (
    <article className="card group flex flex-col overflow-hidden">
      <div className="relative overflow-hidden">
        <Photo src={full ? o.photo : null} fallback={TRUCK_FALLBACK} alt={vehicleLabel(o.vehicle_type, lang)} />
        <span className="chip absolute top-3 start-3 bg-brand-900/90 text-white"><Icon name="truck" className="size-3.5" />{vehicleLabel(o.vehicle_type, lang)}</span>
        {full && o.is_verified && <span className="chip absolute top-3 end-3 bg-white text-brand-800"><Icon name="shield" className="size-3.5" />{t('offer.verified')}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <Route from={o.from_wilaya} to={o.to_wilaya} />
        {full && <h3 className="line-clamp-1 text-sm font-semibold text-neutral-600">{o.title}</h3>}
        <dl className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-neutral-50 p-2"><dt className="text-neutral-500">{t('offer.capacity')}</dt><dd className="font-bold">{fmtWeight(o.available_capacity_kg, lang)}</dd></div>
          <div className="rounded-lg bg-neutral-50 p-2"><dt className="text-neutral-500">{t('offer.available')}</dt><dd className="font-bold">{fmtDate(o.available_from, lang)}</dd></div>
        </dl>
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-neutral-100 pt-3">
          {full ? (
            <>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-neutral-700">{o.business_name || o.provider_name}</p>
                <Stars value={o.rating_avg} count={o.rating_count} />
              </div>
              <div className="text-end">
                <p className="text-sm font-black text-brand-700">{o.price_unit === 'negotiable' || o.price_dzd == null ? t('offer.negotiable') : fmtDZD(o.price_dzd, lang)}</p>
                {o.price_unit !== 'negotiable' && o.price_dzd != null && <p className="text-[11px] text-neutral-500">{t(`unit.${o.price_unit}` as any)}</p>}
              </div>
            </>
          ) : (
            <span className="flex items-center gap-1 text-xs font-bold text-neutral-500"><Icon name="lock" className="size-3.5" />{t('market.locked')}</span>
          )}
        </div>
        <Link to={full ? `/trucks/${o.id}` : '/subscribe'} className={full ? 'btn-dark' : 'btn-light'}>
          {full ? t('market.details') : t('market.subscribeCta')}
        </Link>
      </div>
    </article>
  );
}

export function CargoCard({ c, full }: { c: Cargo; full: boolean }) {
  const { t, lang } = useI18n();
  return (
    <article className="card group flex flex-col overflow-hidden">
      <div className="relative overflow-hidden">
        <Photo src={full ? c.photo : null} fallback={CARGO_FALLBACK} alt={cargoLabel(c.cargo_type, lang)} />
        <span className="chip absolute top-3 start-3 bg-amber-500 text-white"><Icon name="box" className="size-3.5" />{cargoLabel(c.cargo_type, lang)}</span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <Route from={c.pickup_wilaya} to={c.dropoff_wilaya} />
        {full && <h3 className="line-clamp-1 text-sm font-semibold text-neutral-600">{c.title}</h3>}
        <dl className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-neutral-50 p-2"><dt className="text-neutral-500">{t('cargo.weight')}</dt><dd className="font-bold">{fmtWeight(c.weight_kg, lang)}</dd></div>
          <div className="rounded-lg bg-neutral-50 p-2"><dt className="text-neutral-500">{t('cargo.date')}</dt><dd className="font-bold">{fmtDate(c.pickup_date, lang)}</dd></div>
        </dl>
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-neutral-100 pt-3">
          {full ? (
            <>
              <p className="truncate text-xs font-bold text-neutral-700">{c.customer_name}</p>
              <p className="text-sm font-black text-amber-600">{c.budget_dzd ? fmtDZD(c.budget_dzd, lang) : t('offer.negotiable')}</p>
            </>
          ) : (
            <span className="flex items-center gap-1 text-xs font-bold text-neutral-500"><Icon name="lock" className="size-3.5" />{t('market.locked')}</span>
          )}
        </div>
        <Link to={full ? `/cargo/${c.id}` : '/subscribe'} className={full ? 'btn-dark' : 'btn-light'}>
          {full ? t('market.details') : t('market.subscribeCta')}
        </Link>
      </div>
    </article>
  );
}

export function useMapItems() {
  const { wName } = useData();
  const { t, lang } = useI18n();
  return (kind: 'truck' | 'cargo', rows: any[], full: boolean): MapItem[] =>
    (rows || []).filter((r) => r.from_lat != null).map((r) => ({
      id: r.id, kind,
      from: [Number(r.from_lat), Number(r.from_lng)],
      to: r.to_lat != null ? [Number(r.to_lat), Number(r.to_lng)] : null,
      popup: (
        <div className="min-w-44 space-y-1 text-xs">
          <p className="font-extrabold">{wName(kind === 'truck' ? r.from_wilaya : r.pickup_wilaya)} ← {kind === 'truck' ? (r.to_wilaya ? wName(r.to_wilaya) : t('anywhere')) : wName(r.dropoff_wilaya)}</p>
          <p>{kind === 'truck' ? `${vehicleLabel(r.vehicle_type, lang)} · ${fmtWeight(r.available_capacity_kg, lang)}` : `${cargoLabel(r.cargo_type, lang)} · ${fmtWeight(r.weight_kg, lang)}`}</p>
          <p>{fmtDate(kind === 'truck' ? r.available_from : r.pickup_date, lang)}</p>
          <a href={full ? `/${kind === 'truck' ? 'trucks' : 'cargo'}/${r.id}` : '/subscribe'} className="font-bold text-brand-700">{full ? t('market.details') : t('market.subscribeCta')} ›</a>
        </div>
      ),
    }));
}
