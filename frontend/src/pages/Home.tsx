import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useData, fmtNum } from '../lib/data';
import { useAuth } from '../lib/auth';
import { Icon, PageLoader } from '../components/ui';
import { SearchPanel } from './Market';
import { CargoCard, OfferCard, useMapItems } from '../components/Listings';
import { MarketMap, WilayaActivityMap } from '../components/MapView';
import { PlanCards } from './Subscribe';

const HERO_IMG = 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=2000&q=70';
const POPULAR = [16, 19, 31, 25, 23, 6, 13];
const WILAYA_IMG: Record<number, string> = {
  16: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=600&q=60',
  19: 'https://images.unsplash.com/photo-1592838064575-70ed626d3a0e?auto=format&fit=crop&w=600&q=60',
  31: 'https://images.unsplash.com/photo-1494412574643-ff11b0a5c1c3?auto=format&fit=crop&w=600&q=60',
  25: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=60',
  23: 'https://images.unsplash.com/photo-1580674684081-7617fbf3d745?auto=format&fit=crop&w=600&q=60',
  6: 'https://images.unsplash.com/photo-1616432043562-3671ea2e5242?auto=format&fit=crop&w=600&q=60',
  13: 'https://images.unsplash.com/photo-1566576721346-d4a3b4eaeb55?auto=format&fit=crop&w=600&q=60',
};

function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-2xl font-black text-ink sm:text-3xl">{title}</h2>
        {subtitle && <p className="mt-1 text-neutral-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export default function Home() {
  const { t, lang, pick } = useI18n();
  const { wilayas, byCode } = useData();
  const { user } = useAuth();
  const nav = useNavigate();
  const [stats, setStats] = useState<any>(null);
  const [content, setContent] = useState<Record<string, { ar: string; fr: string }>>({});
  const [tab, setTab] = useState<'trucks' | 'cargo'>('trucks');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [market, setMarket] = useState<any>(null);
  const toMap = useMapItems();

  useEffect(() => {
    api('/public/stats').then(setStats).catch(() => {});
    api('/public/content').then((r) => setContent(r.items)).catch(() => {});
  }, []);
  useEffect(() => {
    setMarket(null);
    api(`/market/${tab === 'trucks' ? 'offers' : 'cargo'}${qs({ pageSize: view === 'map' ? 50 : 8 })}`).then(setMarket).catch(() => setMarket({ items: [], full: false, error: true }));
  }, [tab, view, user]);

  const c = (k: string, fallback: string) => content[k]?.[lang] || fallback;
  const go = (k: 'trucks' | 'cargo', f: Record<string, string>) => nav(`/${k}${qs(f)}`);

  return (
    <>
      {/* ─── Hero ─── */}
      <section className="relative isolate overflow-hidden bg-ink">
        <img src={HERO_IMG} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-55" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-l from-brand-950/95 via-brand-950/75 to-black/40 rtl:bg-gradient-to-r" />
        <div className="container-x pt-16 pb-40 sm:pt-24 sm:pb-48">
          <div className="max-w-2xl text-white">
            <span className="chip mb-5 bg-white/10 px-3 py-1 text-sm text-brand-200 ring-1 ring-white/20 backdrop-blur">
              <Icon name="route" className="size-4" /> {t('hero.badge')}
            </span>
            <h1 className="text-4xl leading-tight font-black sm:text-5xl lg:text-6xl">
              {c('hero.title', t('hero.title'))}
              <span className="mt-2 block text-2xl font-extrabold text-brand-300 sm:text-3xl">{t('hero.title2')}</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-8 text-neutral-200 sm:text-lg">{c('hero.subtitle', t('hero.subtitle'))}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/trucks" className="btn bg-brand-500 px-6 py-3.5 text-base text-white hover:bg-brand-400"><Icon name="truck" />{t('hero.trucks')}</Link>
              <Link to="/cargo" className="btn bg-white px-6 py-3.5 text-base text-brand-900 hover:bg-neutral-100"><Icon name="box" />{t('hero.cargo')}</Link>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Search (overlaps hero) ─── */}
      <section className="container-x relative z-10 -mt-28 sm:-mt-32">
        <h2 className="sr-only">{t('search.title')}</h2>
        <SearchPanel kind="trucks" onSearch={go} showKindSwitch />
        {stats && (
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['truck', stats.offers, t('stats.offers')], ['box', stats.cargo, t('stats.cargo')], ['users', stats.providers, t('stats.providers')], ['map', 58, t('stats.wilayas')]].map(([icon, n, label]) => (
              <div key={label as string} className="card flex items-center gap-3 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={icon as string} /></span>
                <div><dd className="text-xl font-black text-ink">{fmtNum(n as number, lang)}</dd><dt className="text-xs font-semibold text-neutral-500">{label as string}</dt></div>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* ─── Popular wilayas ─── */}
      <section className="container-x mt-16">
        <SectionTitle title={t('popular.title')} subtitle={t('popular.subtitle')} />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {POPULAR.map((code) => {
            const w = byCode[code];
            return (
              <Link key={code} to={`/trucks?from=${code}`} className="group relative isolate h-36 overflow-hidden rounded-2xl bg-brand-900 sm:h-44">
                <img src={WILAYA_IMG[code]} alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-60 transition duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 to-transparent" />
                <div className="flex h-full flex-col justify-end p-4 text-white">
                  <p className="text-lg font-black">{w ? pick(w.name_ar, w.name_fr) : code}</p>
                  <p className="text-xs font-semibold text-brand-200">{fmtNum(stats?.by_wilaya?.[code] ?? 0, lang)} {t('popular.listings')}</p>
                </div>
              </Link>
            );
          })}
          <a href="#wilaya-map" className="flex h-36 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 text-brand-800 sm:h-44">
            <Icon name="map" className="size-7" />
            <span className="font-black">{t('popular.other')}</span>
            <span className="text-xs font-semibold">58</span>
          </a>
        </div>
        <div id="wilaya-map" className="mt-6 scroll-mt-24">
          <WilayaActivityMap height={380} onPick={(code) => nav(`/trucks?from=${code}`)}
            points={wilayas.map((w) => ({ code: w.code, lat: w.lat, lng: w.lng, label: pick(w.name_ar, w.name_fr), count: stats?.by_wilaya?.[w.code] ?? 0 }))} />
        </div>
      </section>

      {/* ─── Marketplace ─── */}
      <section className="container-x mt-16">
        <SectionTitle title={t('market.title')}
          action={
            <div className="flex flex-wrap gap-2">
              <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-black/10">
                {(['trucks', 'cargo'] as const).map((x) => (
                  <button key={x} onClick={() => setTab(x)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${tab === x ? 'bg-brand-900 text-white' : 'text-neutral-600'}`}>
                    {x === 'trucks' ? t('market.trucks') : t('market.cargo')}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-black/10">
                {(['list', 'map'] as const).map((v) => (
                  <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-bold ${view === v ? 'bg-brand-100 text-brand-900' : 'text-neutral-600'}`}>
                    <Icon name={v} className="size-4" />{t(`market.${v}`)}
                  </button>
                ))}
              </div>
            </div>
          } />
        {!market ? <PageLoader /> : view === 'map' ? (
          <MarketMap items={toMap(tab === 'trucks' ? 'truck' : 'cargo', market.items, market.full)} height={460} />
        ) : market.items.length === 0 ? (
          <p className="rounded-2xl bg-white p-8 text-center font-semibold text-neutral-500">{t('market.empty')}</p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {market.items.map((x: any) => tab === 'trucks' ? <OfferCard key={x.id} o={x} full={market.full} /> : <CargoCard key={x.id} c={x} full={market.full} />)}
          </div>
        )}
        <div className="mt-6 text-center">
          <Link to={`/${tab}`} className="btn-dark px-6">{t('market.viewAll')} <Icon name="arrow" className="size-4 rtl:rotate-180" /></Link>
        </div>
      </section>

      {/* ─── Dashboard preview + benefits ─── */}
      <section className="mt-20 bg-brand-950 py-16 text-white">
        <div className="container-x grid items-center gap-12 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-black">{t('dashPreview.title')}</h2>
            <p className="mt-3 max-w-lg text-brand-100/80">{t('dashPreview.subtitle')}</p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <li key={i} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                  <span className="mb-2 grid size-9 place-items-center rounded-lg bg-brand-500/20 text-brand-300"><Icon name={['shield', 'map', 'chat', 'check'][i - 1]} /></span>
                  <p className="font-extrabold">{t(`benefits.${i}.t` as any)}</p>
                  <p className="mt-1 text-sm text-brand-100/70">{t(`benefits.${i}.d` as any)}</p>
                </li>
              ))}
            </ul>
          </div>
          {/* Illustrative mock-up of the dashboard layout (no data) */}
          <div aria-hidden="true" className="rounded-3xl bg-white p-3 text-ink shadow-2xl ring-1 ring-white/10">
            <div className="flex gap-3">
              <div className="hidden w-36 shrink-0 space-y-2 rounded-2xl bg-brand-900 p-3 sm:block">
                <div className="mb-4 h-5 w-20 rounded bg-white/80" />
                {['dash.overview', 'dash.requests', 'dash.messages', 'dash.subscription'].map((k, i) => (
                  <div key={k} className={`rounded-lg px-2 py-1.5 text-[11px] font-bold ${i === 0 ? 'bg-white/15 text-white' : 'text-brand-100/70'}`}>{t(k as any)}</div>
                ))}
              </div>
              <div className="flex-1 space-y-3 p-1">
                <div className="grid grid-cols-3 gap-2">
                  {['dash.activeRequests', 'dash.completed', 'sub.active'].map((k) => (
                    <div key={k} className="rounded-xl bg-neutral-50 p-3"><div className="mb-2 h-4 w-8 rounded bg-brand-500/70" /><p className="text-[10px] font-bold text-neutral-500">{t(k as any)}</p></div>
                  ))}
                </div>
                <div className="flex h-28 items-end gap-1.5 rounded-xl bg-neutral-50 p-3">
                  {[40, 65, 50, 80, 60, 90, 75, 95].map((h, i) => <div key={i} className="flex-1 rounded-t bg-brand-500/80" style={{ height: `${h}%` }} />)}
                </div>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-3 rounded-xl bg-neutral-50 p-2.5">
                    <div className="size-8 rounded-lg bg-brand-100" /><div className="flex-1 space-y-1.5"><div className="h-2.5 w-2/3 rounded bg-neutral-300" /><div className="h-2 w-1/3 rounded bg-neutral-200" /></div>
                    <div className="h-5 w-14 rounded-full bg-brand-100" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Pricing ─── */}
      <section className="container-x mt-16">
        <SectionTitle title={t('pricing.title')} subtitle={t('pricing.subtitle')} />
        <PlanCards onChoose={() => nav(user ? '/subscribe' : '/register')} />
      </section>
    </>
  );
}
