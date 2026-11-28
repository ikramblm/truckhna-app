import { MapContainer, TileLayer, Marker, Popup, Polyline, useMapEvents, CircleMarker, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import type { ReactNode } from 'react';

// Configurable provider (OpenStreetMap by default). Respect the tile provider's usage policy in production.
const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export const ALGERIA_CENTER: [number, number] = [33.5, 3.0];

/*
 * Browsers (Edge/Chrome on slow connections or data saver) may lazy-load images and defer their load
 * events. Leaflet keeps a tile invisible until its load event fires, so deferred events leave the map
 * blank. Same as Leaflet's own createTile, but marks tiles loading="eager" before setting src.
 */
(L.TileLayer as any).include({
  createTile(this: any, coords: L.Coords, done: L.DoneCallback) {
    const tile = document.createElement('img');
    L.DomEvent.on(tile, 'load', L.Util.bind(this._tileOnLoad, this, done, tile));
    L.DomEvent.on(tile, 'error', L.Util.bind(this._tileOnError, this, done, tile));
    if (this.options.crossOrigin || this.options.crossOrigin === '') {
      tile.crossOrigin = this.options.crossOrigin === true ? '' : this.options.crossOrigin;
    }
    if (typeof this.options.referrerPolicy === 'string') tile.referrerPolicy = this.options.referrerPolicy;
    tile.alt = '';
    tile.setAttribute('role', 'presentation');
    tile.loading = 'eager';
    tile.decoding = 'async';
    tile.src = this.getTileUrl(coords);
    return tile;
  },
});

const pinIcon = (color: string, glyph: string) => L.divIcon({
  className: '',
  html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;background:${color};transform:rotate(-45deg);display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.35);border:2px solid #fff">
           <span style="transform:rotate(45deg);color:#fff;font-size:13px;font-weight:800">${glyph}</span></div>`,
  iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28],
});
export const truckIcon = pinIcon('#0b3d2e', 'T');
export const cargoIcon = pinIcon('#d97706', 'C');
export const pickupIcon = pinIcon('#0d844c', 'A');
export const dropoffIcon = pinIcon('#111', 'B');

export type MapItem = {
  id: string; from: [number, number]; to?: [number, number] | null; kind: 'truck' | 'cargo'; popup: ReactNode;
};

/** Listings map: marker at origin, dashed line to destination. Nearby duplicates are offset slightly. */
export function MarketMap({ items, height = 480, zoom = 5 }: { items: MapItem[]; height?: number; zoom?: number }) {
  const seen = new Map<string, number>();
  const placed = items.map((it) => {
    const key = it.from.join(',');
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    const a = n * 0.9;
    const from: [number, number] = n ? [it.from[0] + 0.06 * Math.cos(a) * Math.ceil(n / 6), it.from[1] + 0.08 * Math.sin(a) * Math.ceil(n / 6)] : it.from;
    return { ...it, from };
  });
  return (
    <div style={{ height }} className="overflow-hidden rounded-2xl ring-1 ring-black/5">
      <MapContainer center={ALGERIA_CENTER} zoom={zoom} minZoom={4} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
        {placed.map((it) => (
          <div key={it.id}>
            {it.to && <Polyline positions={[it.from, it.to]} pathOptions={{ color: it.kind === 'truck' ? '#0d844c' : '#d97706', weight: 2, dashArray: '6 6', opacity: 0.7 }} />}
            <Marker position={it.from} icon={it.kind === 'truck' ? truckIcon : cargoIcon}>
              <Popup>{it.popup}</Popup>
            </Marker>
          </div>
        ))}
      </MapContainer>
    </div>
  );
}

/** Wilaya bubbles sized by number of listings. */
export function WilayaActivityMap({ points, onPick, height = 420 }: {
  points: { code: number; lat: number; lng: number; label: string; count: number }[]; onPick?: (code: number) => void; height?: number;
}) {
  return (
    <div style={{ height }} className="overflow-hidden rounded-2xl ring-1 ring-black/5">
      <MapContainer center={ALGERIA_CENTER} zoom={5} minZoom={4} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
        {points.map((p) => (
          <CircleMarker key={p.code} center={[p.lat, p.lng]} radius={p.count ? 6 + Math.min(14, p.count * 3) : 4}
            pathOptions={{ color: '#0b3d2e', weight: 1, fillColor: p.count ? '#16a35f' : '#9ca3af', fillOpacity: p.count ? 0.75 : 0.35 }}
            eventHandlers={{ click: () => onPick?.(p.code) }}>
            <Tooltip direction="top">{p.label}{p.count ? ` · ${p.count}` : ''}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

function ClickCapture({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))) });
  return null;
}

/** Pick pickup (A) and drop-off (B) points; the active target is chosen by the parent. */
export function LocationPicker({ pickup, dropoff, target, onPick, center }: {
  pickup: [number, number] | null; dropoff: [number, number] | null; target: 'pickup' | 'dropoff';
  onPick: (target: 'pickup' | 'dropoff', lat: number, lng: number) => void; center?: [number, number] | null;
}) {
  return (
    <div className="h-80 overflow-hidden rounded-2xl ring-1 ring-black/10">
      <MapContainer key={center ? center.join(',') : 'dz'} center={center || ALGERIA_CENTER} zoom={center ? 9 : 5} minZoom={4} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
        <ClickCapture onClick={(lat, lng) => {
          if (lat < 18 || lat > 38 || lng < -9 || lng > 12) return;
          onPick(target, lat, lng);
        }} />
        {pickup && <Marker position={pickup} icon={pickupIcon} />}
        {dropoff && <Marker position={dropoff} icon={dropoffIcon} />}
        {pickup && dropoff && <Polyline positions={[pickup, dropoff]} pathOptions={{ color: '#0d844c', dashArray: '6 6' }} />}
      </MapContainer>
    </div>
  );
}

/** Route preview for a single listing. */
export function RouteMap({ from, to, height = 260 }: { from: [number, number]; to?: [number, number] | null; height?: number }) {
  const bounds = to ? L.latLngBounds([from, to]).pad(0.3) : undefined;
  return (
    <div style={{ height }} className="overflow-hidden rounded-2xl ring-1 ring-black/5">
      <MapContainer bounds={bounds} center={bounds ? undefined : from} zoom={bounds ? undefined : 8} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
        <Marker position={from} icon={pickupIcon} />
        {to && <Marker position={to} icon={dropoffIcon} />}
        {to && <Polyline positions={[from, to]} pathOptions={{ color: '#0d844c', weight: 3, dashArray: '8 6' }} />}
      </MapContainer>
    </div>
  );
}
