import { areaOf, directionsUrl, hasCoords, isBarePoint, mapEmbedUrl, mapSearchUrl, openInMapsUrl, placeLabel, searchCountry, shortAddress, townOf } from '../mapLinks';
import { toLocalInputValue } from '../../../lib/datetime';

describe('place labels', () => {
    it('knows a point without a name', () => {
        expect(['Location: -21.99363, -46.79166', '19.43261,-99.13321', 'Ubicación: 19.43, -99.13'].map(isBarePoint)).toEqual([true, true, true]);
        expect(['Calle 5, 10', 'Metro Balderas', 'Av. 20 de Noviembre 1.5, 3', ''].map(isBarePoint)).toEqual([false, false, false, false]);
    });
    it('joins name and address, without repeating the name', () => {
        expect(placeLabel({ name: 'Plaza Carso', address: 'Lago Zurich 245, Ampliación Granada, Ciudad de México' })).toBe('Plaza Carso — Lago Zurich 245, Ampliación Granada, Ciudad de México');
        expect(placeLabel({ name: 'Polanco', address: 'Polanco, Ciudad de México' })).toBe('Polanco, Ciudad de México');
        expect(placeLabel({ name: 'Metro Polanco', address: '' })).toBe('Metro Polanco');
    });
    it('builds a short address from a geocoder answer', () => {
        expect(shortAddress({ road: 'Av. Reforma', house_number: '222', suburb: 'Juárez', city: 'Ciudad de México', state: 'CDMX' }, 'x')).toBe('Av. Reforma 222, Juárez, Ciudad de México, CDMX');
        expect(shortAddress(undefined, '19.4, -99.1')).toBe('19.4, -99.1');
        expect(shortAddress({}, 'fallback')).toBe('fallback');
    });
    it('maps the app region to a search country', () => {
        expect(searchCountry('MX')).toBe('mx');
        expect(searchCountry('US')).toBe('us');
        expect(searchCountry('EU')).toBe('any');
        expect(searchCountry('Global')).toBe('any');
        expect(searchCountry(undefined)).toBe('any');
    });
});

describe('short area names', () => {
    it('names the town, or the neighbourhood inside Mexico City', () => {
        expect(townOf({ road: 'Av. Hidalgo', suburb: 'Centro', city: 'Tlalnepantla de Baz', state: 'Estado de México' })).toBe('Tlalnepantla de Baz');
        expect(townOf({ road: 'Orizaba', suburb: 'Roma Norte', city: 'Ciudad de México', state: 'Ciudad de México' })).toBe('Roma Norte');
        expect(townOf({ city: 'Ciudad de México' })).toBe('Ciudad de México');
        expect(townOf({})).toBeUndefined();
        expect(townOf(undefined)).toBeUndefined();
    });
    it('keeps what was searched for unless it was a street', () => {
        expect(areaOf({ name: 'Coyoacán', address: 'Ciudad de México' })).toBe('Coyoacán');
        expect(areaOf({ name: 'Ciudad Satélite', address: 'Ciudad Satélite, Naucalpan de Juárez, Estado de México' })).toBe('Ciudad Satélite');
        expect(areaOf({ name: 'Avenida Hidalgo', address: 'Avenida Hidalgo, Centro, Tlalnepantla de Baz, Estado de México' })).toBe('Tlalnepantla de Baz');
        expect(areaOf({ name: 'Av. Reforma 222', address: 'Av. Reforma 222, Juárez, Ciudad de México, CDMX' })).toBe('Juárez');
        expect(areaOf({ name: 'Mi ubicación', address: '19.54, -99.19', area: 'Tlalnepantla de Baz' })).toBe('Tlalnepantla de Baz');
        expect(areaOf({ name: 'Mi ubicación', address: '19.54321, -99.19876' })).toBe('Mi ubicación');
    });
});

describe('map links', () => {
    it('knows when a meeting point has a pin', () => {
        expect(hasCoords({ lat: 19.4, lng: -99.1 })).toBe(true);
        expect(hasCoords({ lat: 0, lng: 0 })).toBe(true);
        expect(hasCoords({ lat: null, lng: null })).toBe(false);
        expect(hasCoords({})).toBe(false);
        expect(hasCoords(null)).toBe(false);
    });
    it('opens the pin when there is one, otherwise searches the written place', () => {
        expect(openInMapsUrl({ label: 'Plaza Carso', lat: 19.44, lng: -99.2 })).toBe('https://www.google.com/maps?q=19.44,-99.2');
        expect(openInMapsUrl({ label: 'Metro Polanco, salida norte' })).toBe('https://www.google.com/maps/search/?api=1&query=Metro%20Polanco%2C%20salida%20norte');
        expect(mapSearchUrl('a&b=c')).toContain('query=a%26b%3Dc');
        expect(directionsUrl(19.44, -99.2)).toBe('https://www.google.com/maps/dir/?api=1&destination=19.44,-99.2');
    });
    it('embeds a map centred on the point with a marker', () => {
        const url = new URL(mapEmbedUrl(19.44, -99.2));
        expect(url.hostname).toBe('www.openstreetmap.org');
        expect(url.searchParams.get('marker')).toBe('19.44,-99.2');
        const [w, s, e, n] = url.searchParams.get('bbox')!.split(',').map(Number);
        expect(w).toBeLessThan(-99.2); expect(e).toBeGreaterThan(-99.2);
        expect(s).toBeLessThan(19.44); expect(n).toBeGreaterThan(19.44);
    });
});

describe('meetup time', () => {
    it('shows a saved time in the device time zone, not UTC', () => {
        const d = new Date(2026, 11, 5, 20, 51);   // local 5 Dec 2026 20:51
        expect(toLocalInputValue(d)).toBe('2026-12-05T20:51');
        // Round trip through the input keeps the same instant.
        expect(new Date(toLocalInputValue(d)).getTime()).toBe(d.getTime());
    });
});
