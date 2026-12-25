/** Where a parcel can be followed. Carriers whose page takes no number in the address go through one that knows them all. */
export const trackingUrl = (carrier: string | null | undefined, number: string): string => {
    const n = encodeURIComponent(number.replace(/\s+/g, ''));
    switch (carrier) {
        case 'DHL': return `https://www.dhl.com/mx-es/home/rastreo.html?tracking-id=${n}`;
        case 'FedEx': return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
        case 'UPS': return `https://www.ups.com/track?loc=es_MX&tracknum=${n}`;
        default: return `https://t.17track.net/es#nums=${n}`;
    }
};
