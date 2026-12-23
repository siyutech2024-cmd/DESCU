import type { Request, Response as ExpressResponse } from 'express';
import { asyncHandler, badRequest, HttpError } from '../lib/http.js';

/**
 * Map / geo-location proxies. The app never talks to a map provider directly:
 *   - addresses and place search come from OpenStreetMap's Nominatim (no key, but a strict
 *     usage policy: identify the app, at most 1 request per second, cache results);
 *   - the coarse "which country / city is this visitor in" answer comes from the geo headers
 *     Vercel adds to every request, so it costs no upstream call at all.
 *
 * Every answer that does not depend on who asks is cached by the CDN (and by a small
 * in-memory map on warm instances), which is what keeps us inside Nominatim's limits.
 */

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const USER_AGENT = 'DESCU/1.5 (+https://descu.ai; admin@descu.ai)';
const UPSTREAM_TIMEOUT_MS = 6000;

const MX_DEFAULT = { country: 'MX', city: 'Mexico City', countryName: 'Mexico' };

// ---------- helpers (pure, unit-tested) ----------

/** A finite number inside [min, max] from a query value, or null. */
export const parseCoord = (value: unknown, min: number, max: number): number | null => {
    if (typeof value !== 'string' || value.trim() === '') return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

const roundTo = (n: number, decimals: number) => {
    const f = 10 ** decimals;
    return Math.round(n * f) / f;
};

/** `?country=` → Nominatim `countrycodes`: absent = Mexico (the home market), `any` = worldwide. */
export const parseCountryCodes = (value: unknown): string | null => {
    if (value === undefined || value === null || value === '') return 'mx';
    const v = String(value).trim().toLowerCase();
    if (v === 'any') return null;
    return /^[a-z]{2}(,[a-z]{2}){0,4}$/.test(v) ? v : 'mx';
};

/** `?near=lat,lng` → a point rounded to ~11 km, so nearby users share one cached answer. */
export const parseNear = (value: unknown): { lat: number; lng: number } | null => {
    if (typeof value !== 'string') return null;
    const [a, b, ...rest] = value.split(',');
    if (rest.length) return null;
    const lat = parseCoord(a, -90, 90);
    const lng = parseCoord(b, -180, 180);
    return lat === null || lng === null ? null : { lat: roundTo(lat, 1), lng: roundTo(lng, 1) };
};

const acceptLanguage = (lang: unknown) => (lang === 'en' ? 'en, es' : lang === 'zh' ? 'zh, es, en' : 'es, en');

export const buildSearchUrl = (q: string, countryCodes: string | null, near: { lat: number; lng: number } | null): string => {
    const params = new URLSearchParams({ format: 'json', addressdetails: '1', limit: '6', q });
    if (countryCodes) params.set('countrycodes', countryCodes);
    if (near) {
        // A preference, not a filter: results inside ~50 km of the point rank first.
        const d = 0.5;
        params.set('viewbox', [near.lng - d, near.lat + d, near.lng + d, near.lat - d].map(n => roundTo(n, 1)).join(','));
    }
    return `${NOMINATIM}/search?${params.toString()}`;
};

export interface PlaceResult { name: string; address: string; lat: number; lng: number }

interface NominatimRow { lat: string; lon: string; display_name: string; name?: string; address?: Record<string, string> }

/** Nominatim rows → the compact `{ name, address, lat, lng }` the app shows, without duplicates. */
export const toPlaces = (rows: NominatimRow[]): PlaceResult[] => {
    const seen = new Set<string>();
    const places: PlaceResult[] = [];
    for (const r of rows) {
        const lat = Number(r.lat);
        const lng = Number(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const a = r.address ?? {};
        const name = r.name || a.amenity || a.shop || a.road || r.display_name.split(',')[0];
        const parts = [
            a.road && a.house_number ? `${a.road} ${a.house_number}` : a.road,
            a.suburb || a.neighbourhood || a.quarter,
            a.city || a.town || a.village || a.municipality,
            a.state,
        ].filter(Boolean);
        const address = parts.join(', ') || r.display_name;
        const key = `${name}|${address}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        places.push({ name, address, lat, lng });
    }
    return places;
};

const header = (req: Pick<Request, 'headers'>, name: string): string => {
    const v = req.headers[name];
    return (Array.isArray(v) ? v[0] : v) ?? '';
};

const countryName = (code: string): string => {
    try {
        return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
    } catch {
        return code;
    }
};

interface CoarseLocation { country: string; city: string; countryName: string; latitude?: number; longitude?: number }

/** The point a connection maps to: the middle of a city at best, so two decimals are plenty. */
const coarsePoint = (lat: unknown, lng: unknown): Pick<CoarseLocation, 'latitude' | 'longitude'> => {
    const latitude = parseCoord(lat, -90, 90), longitude = parseCoord(lng, -180, 180);
    return latitude === null || longitude === null || (latitude === 0 && longitude === 0) ? {} : { latitude: roundTo(latitude, 2), longitude: roundTo(longitude, 2) };
};

/** Country, city and rough point of the caller from Vercel's geo headers; null when they are missing (local dev). */
export const geoFromHeaders = (req: Pick<Request, 'headers'>): CoarseLocation | null => {
    const country = header(req, 'x-vercel-ip-country').toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) return null;
    let city = header(req, 'x-vercel-ip-city');
    try { city = decodeURIComponent(city); } catch { /* keep as sent */ }
    return { country, city: city || 'Unknown', countryName: countryName(country), ...(city ? coarsePoint(header(req, 'x-vercel-ip-latitude'), header(req, 'x-vercel-ip-longitude')) : {}) };
};

// ---------- upstream ----------

const memory = new Map<string, { at: number; body: unknown }>();
const MEMORY_TTL_MS = 6 * 60 * 60 * 1000;
const MEMORY_MAX = 500;

const nominatim = async (url: string, lang: string): Promise<unknown> => {
    const key = `${lang}|${url}`;
    const hit = memory.get(key);
    if (hit && Date.now() - hit.at < MEMORY_TTL_MS) return hit.body;

    let response: Response;
    try {
        response = await fetch(url, {
            headers: { 'User-Agent': USER_AGENT, 'Accept-Language': lang, Referer: 'https://descu.ai/' },
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        });
    } catch (e: any) {
        throw new HttpError(504, `Map service did not answer (${e?.name ?? 'error'})`);
    }
    // 429 / 5xx from the map service are its problem, not a bug here: say so, and do not cache it.
    if (!response.ok) throw new HttpError(response.status === 429 ? 503 : 502, `Map service error ${response.status}`);

    const body = await response.json();
    if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value as string);
    memory.set(key, { at: Date.now(), body });
    return body;
};

// ---------- handlers ----------

/**
 * Mark an answer as shareable by the CDN. A shared copy is served to every origin (the website,
 * the Android app's WebView), so it must not carry the per-origin CORS headers the global
 * middleware added for whoever happened to ask first.
 */
const shareable = (res: ExpressResponse, cacheControl: string) => {
    res.set('Cache-Control', cacheControl);
    res.set('Access-Control-Allow-Origin', '*');
    res.removeHeader('Access-Control-Allow-Credentials');
};

/** Coordinates → address (Nominatim reverse). Cached for a week: streets do not move. */
export const reverseGeocodeProxy = asyncHandler(async (req, res) => {
    const lat = parseCoord(req.query.lat, -90, 90);
    const lon = parseCoord(req.query.lon, -180, 180);
    if (lat === null || lon === null) throw badRequest('Latitude and longitude are required');

    // ~11 m: precise enough for a street address, coarse enough for neighbours to share a cache entry.
    const url = `${NOMINATIM}/reverse?format=json&lat=${roundTo(lat, 4)}&lon=${roundTo(lon, 4)}&zoom=16&addressdetails=1`;
    const body = await nominatim(url, acceptLanguage(req.query.lang));

    shareable(res, 'public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000');
    res.json(body);
});

/**
 * Place search (Nominatim). `country` limits the search (default Mexico, `any` = worldwide),
 * `near=lat,lng` ranks places around that point first. Returns `{ name, address, lat, lng }[]`.
 */
export const placeSearchProxy = asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
    if (q.length < 2) throw badRequest('Query too short');

    const url = buildSearchUrl(q, parseCountryCodes(req.query.country), parseNear(req.query.near));
    const rows = (await nominatim(url, acceptLanguage(req.query.lang))) as NominatimRow[];

    shareable(res, 'public, max-age=600, s-maxage=86400, stale-while-revalidate=604800');
    res.json(toPlaces(Array.isArray(rows) ? rows : []));
});

/**
 * Visitor → coarse location, used only to pick a starting country / city. Best-effort:
 * any failure answers with the Mexico default instead of an error.
 */
export const ipLocationProxy = asyncHandler(async (req, res) => {
    // Depends on who asks: the browser may keep it, a shared cache must not.
    res.set('Cache-Control', 'private, max-age=3600');

    const fromEdge = geoFromHeaders(req);
    if (fromEdge) return res.json(fromEdge);

    // No edge headers (local development, another host): fall back to an IP lookup.
    const ip = header(req, 'x-forwarded-for').split(',')[0].trim() || req.socket.remoteAddress;
    if (!ip || ip === '::1' || ip === '127.0.0.1') return res.json(MX_DEFAULT);

    try {
        const fetchRes = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, { signal: AbortSignal.timeout(3000) });
        if (!fetchRes.ok) throw new Error(`IP API ${fetchRes.status}`);
        const data = await fetchRes.json();
        res.json({
            country: data.country_code || MX_DEFAULT.country,
            city: data.city || 'Unknown',
            countryName: data.country_name || MX_DEFAULT.countryName,
            ...(data.city ? coarsePoint(String(data.latitude), String(data.longitude)) : {}),
        });
    } catch (e: any) {
        console.error('IP Location Error:', e.message);
        res.json(MX_DEFAULT);
    }
});
