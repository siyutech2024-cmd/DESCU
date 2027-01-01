import type { Promo } from '../../../api/_lib/domain/promo';
import type { PriceTier, ShopType } from '../../../api/_lib/domain/shops';
import type { Stock, StockItem } from '../../../api/_lib/domain/wholesaleStock';
import type { Issue, OrderLine, OrderStatus, Parcel, Payment } from '../../../api/_lib/domain/wholesaleOrders';
import type { ChatOrder, DeskChat, DeskMessage } from '../../../api/_lib/domain/wholesaleChat';
// 管理员后台类型定义

export interface AdminUser {
    id: string;
    email: string;
    role: 'admin' | 'super_admin';
    permissions?: string[];
}

export interface AdminStats {
    totalProducts: number;
    productsToday: number;
    activeProducts: number;
    totalUsers: number;
    totalMessages: number;
    messagesToday: number;
    totalConversations: number;
}

export interface CategoryStat {
    category: string;
    total_count: number;
    active_count: number;
    inactive_count: number;
    pending_count: number;
    promoted_count: number;
    today_count: number;
    week_count: number;
    avg_price: number;
    total_views: number;
}

export interface WeeklyTrend {
    date: string;
    products_count: number;
    total_views: number;
}

export interface AdminProduct {
    id: string;
    seller_id: string;
    seller_name: string;
    seller_email: string;
    seller_avatar: string | null;
    seller_verified: boolean;
    title: string;
    description: string;
    price: number;
    currency: string;
    images: string[];
    category: string;
    delivery_type: string;
    latitude: number;
    longitude: number;
    location_name: string;
    is_promoted: boolean;
    status: 'active' | 'inactive' | 'deleted' | 'pending_review' | 'sold';
    deleted_at: string | null;
    views_count: number;
    reported_count: number;
    created_at: string;
    updated_at?: string;
    review_note?: string; // 审核备注
}

export interface AdminUserInfo {
    id: string;
    name: string;
    email: string;
    avatar: string;
    is_verified: boolean;
    product_count: number;
    conversation_count: number;
}

export interface AdminConversation {
    id: string;
    product_id: string;
    user1_id: string;
    user2_id: string;
    last_message_time: string;
    created_at: string;
    deleted_at: string | null;
    message_count?: number;
    /** null: the listing no longer exists. */
    product_title?: string | null;
    product_image?: string;
    buyer_name?: string;
    seller_name?: string;
}

export interface AdminMessage {
    id: string;
    conversation_id: string;
    sender_id: string;
    sender_name?: string | null;
    sender_role?: 'buyer' | 'seller' | 'system' | null;
    message_type?: string;
    text: string;
    content: string;
    is_read: boolean;
    timestamp: string;
    created_at: string;
    deleted_at: string | null;
    is_flagged: boolean;
    flag_reason: string | null;
}

export interface AdminLog {
    id: string;
    admin_id: string;
    admin_email: string;
    action_type: string;
    target_type: string;
    target_id: string;
    details: any;
    ip_address: string | null;
    user_agent: string | null;
    created_at: string;
}

export interface Pagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface ApiResponse<T> {
    data?: T;
    error?: string;
    message?: string;
}

export interface SystemSetting {
    setting_key: string;
    setting_value: string;
    description: string | null;
    updated_at?: string;
}


export interface IdentityVerification {
    id: string;
    user_id: string;
    doc_type: 'ine' | 'passport' | 'other';
    status: 'pending' | 'approved' | 'rejected';
    reject_reason: string | null;
    submitted_at: string;
    reviewed_at: string | null;
    files_deleted_at: string | null;
    user: { id: string; name?: string; email?: string; avatar_url?: string } | null;
    frontUrl: string | null;
    backUrl: string | null;
    selfieUrl: string | null;
}

export interface StripeStatus {
    ok: boolean;
    checks: { id: string; ok: boolean }[];
    /** Misconfiguration codes (e.g. the webhook secret pasted into the API key setting). */
    problems?: string[];
    mode: { secret: string | null; publishable: string | null };
    webhookSecrets: number;
    account: { id: string; country: string | null; defaultCurrency: string | null; chargesEnabled: boolean | null; payoutsEnabled: boolean | null; name: string | null } | null;
    accountError: string | null;
    publishableKeyAccount: string | null;
    balance: { currency: string; available: number; pending: number }[];
    webhook: {
        endpoints: { url: string; status: string; events: string[]; pointsHere: boolean; coversPayments: boolean; connect: boolean }[];
        error: string | null;
        eventsProcessed: number;
        lastEvent: { event_type: string; created_at: string } | null;
    };
}

export interface AiStatus {
    aiConfigured: boolean;
    pendingReviewCount: number;
    /** Models for prices, reviews and replies, in order. */
    openAiModels: string[];
    /** Models that are shown photos. */
    photoModels: string[];
    /** Models for what somebody is waiting for: searches, translations, questions about an item. */
    quickModels: string[];
    openAiAvailableModels: string[];
    lastWorkingModel: string | null;
}
export interface AiTest {
    model: string; ok: boolean; ms: number; problem?: string;
    answer?: { q: string; wish: string; words: string[]; max_price?: number } | null;
    /** What it saw in a photo, and when it had named it. */
    seen?: { title: string; maybe: string[]; clues: string; estimate: { mid: number } | null; description: string } | null;
    nameMs?: number;
}

// ==================== 批发 ====================

export interface WholesaleInput {
    title_es: string;
    title_zh: string;
    description_es: string;
    note_zh: string;
    /** Group of wholesaleGroups.ts; null: the name decides. */
    grp: string | null;
    /** Number of the warehouse. */
    depot: string | null;
    /** Its number in the supplier's file. */
    ref: string | null;
    shops: ShopType[];
    images: string[];
    tiers: PriceTier[];
    step: number;
    box_units: number | null;
    box_weight_kg: number | null;
    /** Internal: never leaves the admin API. */
    floor_price: number | null;
    in_stock: boolean;
    status: 'active' | 'hidden';
    /** Pieces inside one unit, when a set is sold as one. */
    pack?: number | null;
    /** Internal: what one unit costs, at whom, and what it is called there. */
    cost?: number | null;
    supplier?: string;
    supplier_sku?: string;
    doubt?: string;
    /** Where the supplier's file has it; "=group …" when the file names the group itself. */
    filed?: string;
}
/** A product of a supplier's file. What is not said stays as it is, or empty for a new one. */
export type ImportProduct = Partial<WholesaleInput> & Pick<WholesaleInput, 'title_es' | 'tiers'> & {
    ref: string;
    /** Where the supplier's file has it; which products are one design; why somebody has to decide first. */
    filed?: string; family?: string | null; doubt?: string;
    /** What the server takes off the picture before it keeps it: the supplier's name, number and notes. */
    retouch?: string;
};
export interface ImportResult { added: number; renewed: number; products: { ref: string; code: string; fresh: boolean; status: string }[]; known: string[]; /** Their picture could not be had. */ failed: { ref: string; why: string }[] }
interface ReportPerson { id: string; name: string | null; email: string | null; avatar_url: string | null }
/** Something a user reported, with the names needed to decide (GET /api/admin/user-reports). */
export interface UserReport {
    id: string;
    target_type: 'user' | 'product' | 'message' | 'conversation';
    target_id: string;
    reason: string;
    description: string | null;
    status: string;
    admin_notes: string | null;
    created_at: string;
    reporter: ReportPerson | null;
    reported: ReportPerson | null;
    product: { id: string; title: string; image: string | null; status: string; times: number } | null;
}
export type WholesaleProduct = StockItem;
export type WholesaleStock = Stock & { ready: boolean };
export type { StockAsk as WholesaleAsk } from '../../../api/_lib/domain/wholesaleStock';
export interface WholesaleChange { in_stock?: boolean; status?: 'active' | 'hidden'; grp?: string; /** Somebody has decided: the doubt is gone. */ settled?: boolean }
/** A product of a supplier's file that is in the catalogue already. */
export interface KnownWholesale { ref: string; id: string; code: string; images: string[]; in_stock: boolean; status: 'active' | 'hidden'; grp: string | null }
export interface WholesaleOrder {
    id: string; number: string; status: OrderStatus; shop: ShopType | null; city: string; language: 'es' | 'en' | 'zh';
    items: OrderLine[]; total: number; shipping: number | null; customer: string; tracking: string; note: string;
    replaced_by: string | null; /** The first entry says which post or site brought the customer, when that is known. */
    history: { status: OrderStatus; at: string; from?: string }[]; created_at: string; updated_at: string;
    address?: string; adjust?: number; invoice?: boolean; parcels?: Parcel[]; payments?: Payment[]; issues?: Issue[]; /** By warehouse: when its goods were bought. */ bought?: Record<string, string>;
    paid_at?: string | null; shipped_at?: string | null; done_at?: string | null; /** Code of the distributor who brought the customer, and the settlement that paid for it. */ partner?: string | null; payout?: string | null;
}
export interface WholesaleOrderChange {
    status?: Exclude<OrderStatus, 'replaced'>; shipping?: number | null; customer?: string; address?: string; tracking?: string; note?: string; missing?: string[]; adjust?: number; invoice?: boolean; partner?: string | null;
    lines?: { code: string; pieces: number; unit_price?: number; missing?: boolean }[]; parcels?: Parcel[]; payments?: Payment[]; issues?: Issue[]; bought?: Record<string, string>;
}
/** GET /api/admin/mayoreo/chats: who waits for an answer first. */
export interface ChatDesk { ready: boolean; chats: DeskChat[]; orders: ChatOrder[]; more: boolean; waiting: number; /** This person is told when a customer writes. */ watching: boolean; /** This server can write e-mails. */ mail: boolean }
export interface ChatOpened { chat: DeskChat; messages: DeskMessage[]; orders: WholesaleOrder[]; /** Opens the conversation on any phone, after `?chat=`. */ link: string }
export interface ChatChange { name?: string; contact?: string; city?: string; note?: string; status?: 'open' | 'closed'; waiting?: false }
export interface WholesalePartner {
    id: string; code: string; name: string; phone: string; city: string; about: string; status: 'active' | 'paused'; rate: number; note: string; created_at: string;
    orders: { id: string; number: string; at: string; status: OrderStatus; stage: 'open' | 'earned' | 'paid' | 'lost'; goods: number; commission: number }[];
    sums: { open: number; earned: number; paid: number }; payouts: { id: string; at: string; amount: number; note: string; orders: { number: string; goods: number; commission: number }[] }[];
}
/** A page of 文章和页面, as it is kept. */
export interface SitePage {
    id: string; kind: 'guia' | 'busco' | 'tema'; slug: string; title: string; description: string; body: string; faq: { q: string; a: string }[]; q: string | null; words: string[]; max_price: number | null;
    goods: string[]; category: string | null; keyword: string | null; status: 'draft' | 'published'; publish_at: string | null; created_at: string; updated_at: string;
}
export type SitePageInput = Omit<SitePage, 'id' | 'created_at' | 'updated_at'>;
export interface BuyRequest {
    id: string; page: string | null; q: string; max_price: number | null; city: string | null; contact: string | null; contact_kind: 'whatsapp' | 'email' | null; shown: boolean; status: 'open' | 'closed' | 'hidden'; source: string | null; lang: 'es' | 'en' | 'zh' | null; created_at: string; expires_at: string;
    member: boolean; finds: { id: string; title: string; price: number; currency: string; image: string | null; told: boolean }[];
}
/** GET /api/admin/promo: promotions of other shops, what still runs and what has ended. */
export interface PromoDesk { today: string; live: Promo[]; over: Promo[] }
export interface HotWords { ready: boolean; google: { word: string; traffic: number | null; news: string | null; since: string; goods: number; listings: number }[]; missing: { q: string; side: string; searches: number; empty: number }[] }

export type WholesaleSuggestion = Pick<WholesaleInput, 'title_es' | 'title_zh' | 'description_es' | 'grp' | 'shops'>;

/** GET /api/admin/numbers */
export type NumbersSide = 'mayoreo' | 'usado' | 'all';
interface SearchNumbers { q: string; searches: number; visitors: number; empty: number; near: number; clicks: number; adds: number; leads: number; results: number }
interface ItemNumbers { item: string; title: string; title_zh: string | null; picture: string | null; grp: string | null; price: number | null; seen: number; clicks: number; views: number; seconds: number; adds: number; leads: number; sales: number; rank_score: number | null }
export interface Numbers {
    ready: boolean;
    totals: Record<'visitors' | 'visits' | 'pages' | 'searches' | 'empty' | 'searchers' | 'seen' | 'clicks' | 'clickers' | 'viewers' | 'adds' | 'adders' | 'leads' | 'leaders' | 'seconds' | 'voice' | 'orders' | 'asked' | 'paid' | 'paid_value', number>;
    days: { day: string; visitors: number; searches: number; clicks: number; adds: number; leads: number; orders: number }[];
    searches: SearchNumbers[]; empty: SearchNumbers[]; ignored: SearchNumbers[]; best: ItemNumbers[]; weak: ItemNumbers[];
    groups: { grp: string; seen: number; clicks: number; adds: number; leads: number; sales: number }[];
    places: { pos: number; seen: number; clicks: number }[];
    pages: { path: string; pages: number; visitors: number; seconds: number | null; depth: number | null }[];
    taps: { label: string; path: string; taps: number; visitors: number }[];
    sources: { source: string; visitors: number; adders: number; leaders: number }[];
    cities: { country: string; region: string; city: string; visitors: number; leaders: number }[];
    devices: { device: string; lang: string; visitors: number; leaders: number }[];
    speed: { median: number | null; slow: number | null } | null;
}
/** GET /api/admin/numbers/chatgpt */
export interface ChatGPTNumbers {
    ready: boolean;
    totals: Record<'visitors' | 'lookers' | 'adders' | 'leaders' | 'orders' | 'value' | 'paid' | 'opened' | 'read', number>;
    days: { day: string; visitors: number; opened: number; read: number }[];
    /** An answer, the goods connected there, an advertisement: `from` is source and medium. */
    ways: { from: string; visitors: number; adders: number; leaders: number; orders: number }[];
    landings: { name: string; times: number }[]; opened: { name: string; times: number }[]; read: { name: string; times: number }[];
    items: { item: string; title: string; title_zh: string | null; picture: string | null; looked: number; listed: number; asked: number }[];
}

/** One of the two people of a deal, as the back office sees them. */
export interface DealPerson { id: string; name: string | null; email: string | null; avatar_url: string | null; created_at: string }
export interface DealOrder {
    id: string; status: string; payment_method: string | null; order_type: string | null; currency: string | null; created_at: string;
    total_amount: number | null; product_amount: number | null; shipping_fee: number | null; seller_fee: number | null; payment_captured?: boolean | null; transferred_to_seller?: boolean | null;
    shipping_carrier?: string | null; tracking_number?: string | null; meetup_location?: string | null; meetup_time?: string | null; closed_reason?: string | null; closes_at?: string | null;
    product: { id: string; title: string; images: string[] | null; status: string } | null; buyer: DealPerson | null; seller: DealPerson | null; conversationId: string | null;
}
/** GET /api/admin/disputes */
export interface AdminDispute {
    id: string; order_id: string; status: string; reason: string; description: string | null; photos: string[] | null; created_by: string | null; created_at: string; admin_note: string | null;
    order: DealOrder | null; steps: { event_type: string; description: string | null; created_at: string }[];
}
/** GET /api/admin/refunds: `retry` says that the server goes on trying by itself. */
export interface RefundProblem extends Pick<DealOrder, 'id' | 'status' | 'total_amount' | 'currency' | 'product' | 'buyer' | 'seller' | 'conversationId'> { refund_error: string; stripe_payment_intent_id: string | null; retry: boolean }
/** GET /api/admin/notices */
export interface NoticeStatus {
    mail: { ready: boolean; from: string; today: number; max: number }; web: { ready: boolean; devices: number }; app: { ready: boolean; devices: number };
    /** Sent to browsers and phones in the last day. */
    pushed: number;
}
