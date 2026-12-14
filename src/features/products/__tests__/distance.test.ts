import { approxArea, rememberArea, restoreArea } from '../../location/browsingArea';
import { formatDistance, isMeaningfulDistance } from '../distance';

test('display both close and long distances, never display invalid distances', () => {
    expect(formatDistance(0.44)).toBe('< 1 km');
    expect(isMeaningfulDistance(7322.8)).toBe(true);
    expect(formatDistance(7322.8)).toBe('≈ 7323 km');
    for (const km of [-1, NaN, Infinity, undefined]) expect(isMeaningfulDistance(km)).toBe(false);
});

test('only approximate coordinates survive a reload, and can be cleared', () => {
    const data = new Map<string, string>();
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => data.set(key, value),
        removeItem: (key: string) => data.delete(key),
    } });
    rememberArea('MX', { lat: 19.43261, lng: -99.13322, label: 'Street 123' });
    expect(JSON.parse([...data.values()][0])).toEqual({ region: 'MX', lat: 19.43, lng: -99.13 });
    expect(restoreArea('MX', 'Area')).toEqual({ lat: 19.43, lng: -99.13, label: 'Area' });
    expect(restoreArea('US', 'Area')).toBeNull();
    rememberArea('MX', null);
    expect(restoreArea('MX', 'Area')).toBeNull();
});

test('missing, placeholder and impossible coordinates do not establish an origin', () => {
    for (const point of [{}, { lat: 0, lng: 0 }, { lat: 12, lng: 190 }, { lat: NaN, lng: 3 }]) {
        expect(approxArea({ ...point, label: 'Area' })).toBeNull();
    }
});
