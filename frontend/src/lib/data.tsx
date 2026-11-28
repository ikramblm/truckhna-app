import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { useI18n, type Lang } from './i18n';

export type Wilaya = { code: number; name_ar: string; name_fr: string; lat: number; lng: number };

export const VEHICLE_TYPES = ['van', 'light_truck', 'medium_truck', 'heavy_truck', 'semi_trailer', 'flatbed', 'refrigerated', 'tanker', 'tipper', 'car_carrier'] as const;
export const CARGO_TYPES = ['general', 'food', 'refrigerated', 'construction', 'furniture', 'agricultural', 'livestock', 'industrial', 'vehicles', 'liquids', 'hazardous', 'other'] as const;

const VEHICLE_LABELS: Record<string, [string, string]> = {
  van: ['شاحنة صغيرة (فان)', 'Fourgon'], light_truck: ['شاحنة خفيفة', 'Camion léger'], medium_truck: ['شاحنة متوسطة', 'Camion moyen'],
  heavy_truck: ['شاحنة ثقيلة', 'Poids lourd'], semi_trailer: ['نصف مقطورة', 'Semi-remorque'], flatbed: ['شاحنة مسطحة', 'Plateau'],
  refrigerated: ['شاحنة مبردة', 'Frigorifique'], tanker: ['صهريج', 'Citerne'], tipper: ['شاحنة قلابة', 'Benne'], car_carrier: ['ناقلة سيارات', 'Porte-voitures'],
};
const CARGO_LABELS: Record<string, [string, string]> = {
  general: ['بضائع عامة', 'Marchandises générales'], food: ['مواد غذائية', 'Alimentaire'], refrigerated: ['بضائع مبردة', 'Produits frais'],
  construction: ['مواد بناء', 'Matériaux de construction'], furniture: ['أثاث', 'Mobilier'], agricultural: ['منتجات فلاحية', 'Produits agricoles'],
  livestock: ['مواشي', 'Bétail'], industrial: ['معدات صناعية', 'Équipement industriel'], vehicles: ['مركبات', 'Véhicules'],
  liquids: ['سوائل', 'Liquides'], hazardous: ['مواد خطرة', 'Matières dangereuses'], other: ['أخرى', 'Autre'],
};

export const vehicleLabel = (v: string | null | undefined, lang: Lang) => (v ? VEHICLE_LABELS[v]?.[lang === 'ar' ? 0 : 1] ?? v : '');
export const cargoLabel = (v: string | null | undefined, lang: Lang) => (v ? CARGO_LABELS[v]?.[lang === 'ar' ? 0 : 1] ?? v : '');

type Ctx = { wilayas: Wilaya[]; byCode: Record<number, Wilaya>; wName: (code?: number | null) => string };
const DataContext = createContext<Ctx>({ wilayas: [], byCode: {}, wName: () => '' });

export function DataProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  const [wilayas, setWilayas] = useState<Wilaya[]>([]);
  useEffect(() => {
    api<{ items: Wilaya[] }>('/public/wilayas').then((r) => setWilayas(r.items)).catch(() => {});
  }, []);
  const byCode = Object.fromEntries(wilayas.map((w) => [w.code, w]));
  const wName = useCallback((code?: number | null) => {
    if (!code) return '';
    const w = byCode[code];
    return w ? `${String(code).padStart(2, '0')} - ${lang === 'ar' ? w.name_ar : w.name_fr}` : String(code);
  }, [byCode, lang]);
  return <DataContext.Provider value={{ wilayas, byCode, wName }}>{children}</DataContext.Provider>;
}

export const useData = () => useContext(DataContext);

// ─── Formatting ───
export const fmtNum = (n: number | null | undefined, lang: Lang) =>
  n === null || n === undefined ? '' : new Intl.NumberFormat(lang === 'ar' ? 'ar-DZ' : 'fr-DZ', { numberingSystem: 'latn' } as any).format(n);
export const fmtDZD = (n: number | null | undefined, lang: Lang) => (n === null || n === undefined ? '' : `${fmtNum(n, lang)} ${lang === 'ar' ? 'دج' : 'DA'}`);
export const fmtDate = (d: string | null | undefined, lang: Lang) =>
  d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString(lang === 'ar' ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric', numberingSystem: 'latn' } as any) : '';
export const fmtDateTime = (d: string | null | undefined, lang: Lang) =>
  d ? new Date(d).toLocaleString(lang === 'ar' ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' } as any) : '';
export const fmtWeight = (kg: number | null | undefined, lang: Lang) =>
  kg === null || kg === undefined ? '' : kg >= 1000 ? `${fmtNum(Math.round(kg / 100) / 10, lang)} ${lang === 'ar' ? 'طن' : 't'}` : `${fmtNum(kg, lang)} ${lang === 'ar' ? 'كغ' : 'kg'}`;
export const today = () => new Date().toISOString().slice(0, 10);
