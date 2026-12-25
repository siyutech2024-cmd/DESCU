/** A second-hand listing as assistants and the pages of the back office show it. */
export interface AgentListing {
    id: string; url: string; title: string; price: number; currency: string; category: string | null;
    city: string | null; image: string | null; condition: 'new' | 'used' | null; delivery: string | null; seller: string | null;
    seller_verified: boolean; promoted: boolean; distance_km?: number | null; posted_at: string | null;
}
