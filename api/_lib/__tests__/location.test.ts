import { buildSearchUrl, geoFromHeaders, parseCoord, parseCountryCodes, parseNear, toPlaces } from '../controllers/locationController';

describe('map proxy input', () => {
    it('accepts only real coordinates', () => {
        expect(parseCoord('19.4326', -90, 90)).toBe(19.4326);
        expect(parseCoord('-99.13', -180, 180)).toBe(-99.13);
        expect(parseCoord('91', -90, 90)).toBeNull();
        expect(parseCoord('', -90, 90)).toBeNull();
        expect(parseCoord(undefined, -90, 90)).toBeNull();
        // Anything that could smuggle extra parameters into the upstream URL is rejected.
        expect(parseCoord('19.4&email=x', -90, 90)).toBeNull();
        expect(parseCoord(['19', '20'], -90, 90)).toBeNull();
    });
    it('defaults the search to Mexico, allows other markets and worldwide', () => {
        expect(parseCountryCodes(undefined)).toBe('mx');
        expect(parseCountryCodes('US')).toBe('us');
        expect(parseCountryCodes('mx,us')).toBe('mx,us');
        expect(parseCountryCodes('any')).toBeNull();
        expect(parseCountryCodes('mx&limit=50')).toBe('mx');
    });
    it('rounds the "near" point so neighbours share a cached answer', () => {
        expect(parseNear('19.4326,-99.1332')).toEqual({ lat: 19.4, lng: -99.1 });
        expect(parseNear('19.4326')).toBeNull();
        expect(parseNear('a,b')).toBeNull();
        expect(parseNear('1,2,3')).toBeNull();
    });
    it('builds the upstream search with country and area preference', () => {
        const url = new URL(buildSearchUrl('plaza carso', 'mx', { lat: 19.4, lng: -99.2 }));
        expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
        expect(url.searchParams.get('q')).toBe('plaza carso');
        expect(url.searchParams.get('countrycodes')).toBe('mx');
        expect(url.searchParams.get('viewbox')).toBe('-99.7,19.9,-98.7,18.9');
        expect(url.searchParams.get('bounded')).toBeNull();
        expect(new URL(buildSearchUrl('tokyo tower', null, null)).searchParams.has('countrycodes')).toBe(false);
    });
});

describe('map proxy output', () => {
    it('turns Nominatim rows into compact places without duplicates', () => {
        const row = { lat: '19.4335', lon: '-99.1909', display_name: 'Polanco, Miguel Hidalgo, CDMX, México', name: 'Polanco', address: { road: 'Calle Arquímedes', suburb: 'Polanco', city: 'Ciudad de México', state: 'Ciudad de México' } };
        expect(toPlaces([row, row, { lat: 'x', lon: 'y', display_name: 'broken' }])).toEqual([
            { name: 'Polanco', address: 'Calle Arquímedes, Polanco, Ciudad de México, Ciudad de México', lat: 19.4335, lng: -99.1909 },
        ]);
        expect(toPlaces([{ lat: '1', lon: '2', display_name: 'Somewhere, Far' }])).toEqual([{ name: 'Somewhere', address: 'Somewhere, Far', lat: 1, lng: 2 }]);
    });
    it('reads the visitor country and city from the edge headers', () => {
        expect(geoFromHeaders({ headers: { 'x-vercel-ip-country': 'MX', 'x-vercel-ip-city': 'Mexico%20City' } })).toEqual({ country: 'MX', city: 'Mexico City', countryName: 'Mexico' });
        expect(geoFromHeaders({ headers: { 'x-vercel-ip-country': 'BR', 'x-vercel-ip-city': 'S%C3%A3o%20Paulo' } })?.city).toBe('São Paulo');
        expect(geoFromHeaders({ headers: { 'x-vercel-ip-country': 'US' } })).toEqual({ country: 'US', city: 'Unknown', countryName: 'United States' });
        expect(geoFromHeaders({ headers: {} })).toBeNull();
    });
    it('adds the rough point of the city, and none when the city is unknown', () => {
        const at = { 'x-vercel-ip-country': 'MX', 'x-vercel-ip-latitude': '19.43261', 'x-vercel-ip-longitude': '-99.13321' };
        expect(geoFromHeaders({ headers: { ...at, 'x-vercel-ip-city': 'Mexico%20City' } })).toEqual({ country: 'MX', city: 'Mexico City', countryName: 'Mexico', latitude: 19.43, longitude: -99.13 });
        expect(geoFromHeaders({ headers: at })).toEqual({ country: 'MX', city: 'Unknown', countryName: 'Mexico' });
        expect(geoFromHeaders({ headers: { ...at, 'x-vercel-ip-city': 'X', 'x-vercel-ip-latitude': 'abc' } })).not.toHaveProperty('latitude');
    });
});
