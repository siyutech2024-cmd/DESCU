import type { PriceTier, ShopType } from '../../../api/_lib/domain/shops';
import type { Stock, StockItem } from '../../../api/_lib/domain/wholesaleStock';
import type { OrderLine, OrderStatus } from '../../../api/_lib/domain/wholesaleOrders';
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
    sender_email?: string;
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
    /** Models for photos, prices, reviews and replies, in order. */
    openAiModels: string[];
    /** Models for what somebody is waiting for: searches, translations, questions about an item. */
    quickModels: string[];
    openAiAvailableModels: string[];
    lastWorkingModel: string | null;
}
export interface AiTest { model: string; ok: boolean; ms: number; problem?: string; answer?: { q: string; wish: string; words: string[]; max_price?: number } | null }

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
}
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
export interface WholesaleChange { in_stock?: boolean; status?: 'active' | 'hidden'; grp?: string }
/** A product of a supplier's file that is in the catalogue already. */
export interface KnownWholesale { ref: string; id: string; code: string; images: string[]; in_stock: boolean; status: 'active' | 'hidden'; grp: string | null }
export interface WholesaleOrder {
    id: string; number: string; status: OrderStatus; shop: ShopType | null; city: string; language: 'es' | 'en' | 'zh';
    items: OrderLine[]; total: number; shipping: number | null; customer: string; tracking: string; note: string;
    replaced_by: string | null; /** The first entry says which post or site brought the customer, when that is known. */
    history: { status: OrderStatus; at: string; from?: string }[]; created_at: string; updated_at: string;
}
export interface WholesaleOrderChange { status?: Exclude<OrderStatus, 'replaced'>; shipping?: number | null; customer?: string; tracking?: string; note?: string; missing?: string[] }
export type WholesaleSuggestion = Pick<WholesaleInput, 'title_es' | 'title_zh' | 'description_es' | 'grp' | 'shops'>;
