// 管理员后台API服务

import { apiFetch, ApiError, type ApiRequestOptions } from '@/lib/api/client';
import * as AdminTypes from '../types/admin';
import type { PageView } from '../../../api/_lib/domain/pages';
import type { PromoInput } from '../../../api/_lib/schemas/promo';
import type { ChatLang, DeskChat, DeskMessage } from '../../../api/_lib/domain/wholesaleChat';

/** Error thrown by every `adminApi` call that fails (non-2xx, `{ error }` body, or network failure). */
export class AdminApiError extends Error {
    readonly status: number;
    readonly body: unknown;

    constructor(status: number, message: string, body?: unknown) {
        super(message);
        this.name = 'AdminApiError';
        this.status = status;
        this.body = body;
    }
}

/** Human-readable message for any error thrown by `adminApi`. */
export const getAdminErrorMessage = (error: unknown, fallback = '请求失败'): string => {
    if (error instanceof Error && error.message.trim()) return error.message;
    if (typeof error === 'string' && error.trim()) return error;
    return fallback;
};

const hasErrorField = (value: unknown): value is { error: string } =>
    !!value && typeof value === 'object' && typeof (value as Record<string, unknown>).error === 'string'
    && ((value as Record<string, unknown>).error as string).trim() !== '';

/**
 * Admin request helper.
 * Wraps the shared API client and resolves to the `{ data }` envelope the admin pages expect.
 * Any failure (non-2xx response, a 2xx body carrying `{ error }`, or a network error)
 * is THROWN as an `AdminApiError` — callers must `try/catch` and never treat a resolved
 * promise as anything other than success.
 * Call sites pass RequestInit-style options (`method`, JSON-string `body`, `headers`).
 */
async function apiRequest<T>(
    endpoint: string,
    options: RequestInit = {}
): Promise<AdminTypes.ApiResponse<T>> {
    let data: T;
    try {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
        data = await apiFetch<T>(endpoint, {
            method: (options.method as ApiRequestOptions['method']) || 'GET',
            body,
            headers: options.headers as Record<string, string> | undefined,
            auth: 'optional',
        });
    } catch (error) {
        if (error instanceof AdminApiError) throw error;
        if (error instanceof ApiError) {
            throw new AdminApiError(error.status, error.message || '请求失败', error.body);
        }
        console.error('API请求错误:', error);
        throw new AdminApiError(0, error instanceof Error && error.message ? `网络错误: ${error.message}` : '网络错误');
    }

    // Some endpoints report failures with a 2xx status and an `{ error }` body.
    if (hasErrorField(data)) {
        throw new AdminApiError(200, data.error, data);
    }

    return { data };
}

// ==================== 认证 ====================

// 辅助函数：清理无效参数
const cleanParams = (params: any) => {
    const cleaned: any = {};
    Object.keys(params).forEach(key => {
        if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
            cleaned[key] = params[key];
        }
    });
    return cleaned;
};

export const adminApi = {
    // 获取当前管理员信息
    getAdminInfo: async () => {
        return apiRequest<AdminTypes.AdminUser>('/api/admin/auth/me');
    },

    // ==================== 仪表板 ====================

    getDashboardStats: async () => {
        return apiRequest<{
            stats: AdminTypes.AdminStats;
            categoryStats: AdminTypes.CategoryStat[];
            weeklyTrend: AdminTypes.WeeklyTrend[];
            recentProducts: AdminTypes.AdminProduct[];
        }>('/api/admin/dashboard/stats');
    },

    // ==================== 商品管理 ====================

    getProducts: async (params?: {
        page?: number;
        limit?: number;
        search?: string;
        category?: string;
        status?: string;
        is_promoted?: string;
        seller_id?: string;
        include_deleted?: string;
        sort?: string;
        order?: 'asc' | 'desc';
        minPrice?: number;
        maxPrice?: number;
        startDate?: string;
        endDate?: string;
        promotedOnly?: boolean | null;
    }) => {
        const queryString = new URLSearchParams(cleanParams(params || {})).toString();
        return apiRequest<{
            products: AdminTypes.AdminProduct[];
            pagination: AdminTypes.Pagination;
        }>(`/api/admin/products?${queryString}`);
    },

    getProduct: async (id: string) => {
        return apiRequest<{
            product: AdminTypes.AdminProduct;
            conversationCount: number;
        }>(`/api/admin/products/${id}`);
    },

    updateProduct: async (id: string, updates: Partial<AdminTypes.AdminProduct>) => {
        return apiRequest<{ product: AdminTypes.AdminProduct }>(
            `/api/admin/products/${id}`,
            {
                method: 'PUT',
                body: JSON.stringify(updates),
            }
        );
    },

    deleteProduct: async (id: string) => {
        return apiRequest(`/api/admin/products/${id}`, {
            method: 'DELETE',
        });
    },

    restoreProduct: async (id: string) => {
        return apiRequest(`/api/admin/products/${id}/restore`, {
            method: 'POST',
        });
    },

    updateProductStatus: async (id: string, status: string) => {
        return apiRequest(`/api/admin/products/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
        });
    },

    updateProductPromotion: async (id: string, is_promoted: boolean) => {
        return apiRequest(`/api/admin/products/${id}/promote`, {
            method: 'PATCH',
            body: JSON.stringify({ is_promoted }),
        });
    },

    batchUpdateProducts: async (productIds: string[], updates: any) => {
        return apiRequest<{ updated: number }>(`/api/admin/products/batch`, {
            method: 'POST',
            body: JSON.stringify({ productIds, updates }),
        });
    },

    // ==================== 交易管理 ====================

    getOrders: async (params?: any) => {
        const queryString = new URLSearchParams(cleanParams(params || {})).toString();
        return apiRequest(`/api/admin/orders?${queryString}`);
    },

    markOrderAsPaid: async (id: string, notes?: string) => {
        return apiRequest(`/api/admin/orders/${id}/mark-paid`, {
            method: 'POST',
            body: JSON.stringify({ notes })
        });
    },

    getDisputes: async (status: 'open' | 'done', page = 1) => {
        return apiRequest<{ disputes: AdminTypes.AdminDispute[]; total: number }>(`/api/admin/disputes?status=${status}&page=${page}&limit=50`);
    },
    /** `paidBack` false: the refund did not go through yet and is tried again every hour. */
    resolveDispute: async (disputeId: string, action: 'refund' | 'release', adminNote: string) => {
        return apiRequest<{ paidBack: boolean | null }>('/api/admin/disputes/resolve', { method: 'POST', body: JSON.stringify({ disputeId, action, adminNote }) });
    },
    /** How many deals wait for a person. */
    getAttention: async () => {
        return apiRequest<{ disputes: number; payouts: number; refunds: number }>('/api/admin/attention');
    },
    getRefundProblems: async () => {
        return apiRequest<{ orders: AdminTypes.RefundProblem[] }>('/api/admin/refunds');
    },
    refundAgain: async (id: string) => {
        return apiRequest<{ success: boolean; why: string | null }>(`/api/admin/orders/${id}/refund-again`, { method: 'POST' });
    },
    refundSettled: async (id: string) => {
        return apiRequest(`/api/admin/orders/${id}/refund-settled`, { method: 'POST' });
    },

    // ==================== 通知 ====================

    getNoticeStatus: async () => {
        return apiRequest<AdminTypes.NoticeStatus>('/api/admin/notices');
    },
    testNotice: async () => {
        return apiRequest<{ success: boolean; to: string; why: string | null }>('/api/admin/notices/test', { method: 'POST' });
    },

    // ==================== 用户管理 ====================

    getUsers: async (params?: {
        page?: number;
        limit?: number;
        search?: string;
        is_verified?: string;
        start_date?: string;
        end_date?: string;
    }) => {
        const queryString = new URLSearchParams(cleanParams(params || {})).toString();
        return apiRequest<{
            users: AdminTypes.AdminUserInfo[];
            pagination: AdminTypes.Pagination;
        }>(`/api/admin/users?${queryString}`);
    },

    getUser: async (id: string) => {
        return apiRequest<{
            user: AdminTypes.AdminUserInfo;
            products: AdminTypes.AdminProduct[];
            conversations: AdminTypes.AdminConversation[];
        }>(`/api/admin/users/${id}`);
    },

    updateUserVerification: async (id: string, is_verified: boolean) => {
        return apiRequest(`/api/admin/users/${id}/verify`, {
            method: 'PATCH',
            body: JSON.stringify({ is_verified }),
        });
    },

    deleteUser: async (id: string, hard_delete: boolean = false) => {
        return apiRequest(`/api/admin/users/${id}`, {
            method: 'DELETE',
            body: JSON.stringify({ hard_delete }),
        });
    },

    // ==================== 消息管理 ====================

    getConversations: async (params?: {
        page?: number;
        limit?: number;
        product_id?: string;
        user_id?: string;
        include_deleted?: string;
    }) => {
        const queryString = new URLSearchParams(cleanParams(params || {})).toString();
        return apiRequest<{
            conversations: AdminTypes.AdminConversation[];
            pagination: AdminTypes.Pagination;
        }>(`/api/admin/conversations?${queryString}`);
    },

    getConversation: async (id: string) => {
        return apiRequest<{
            conversation: AdminTypes.AdminConversation & { product: AdminTypes.AdminProduct };
            messages: AdminTypes.AdminMessage[];
        }>(`/api/admin/conversations/${id}`);
    },

    deleteConversation: async (id: string, hard_delete: boolean = false) => {
        return apiRequest(`/api/admin/conversations/${id}`, {
            method: 'DELETE',
            body: JSON.stringify({ hard_delete }),
        });
    },

    deleteMessage: async (id: string, hard_delete: boolean = false) => {
        return apiRequest(`/api/admin/messages/${id}`, {
            method: 'DELETE',
            body: JSON.stringify({ hard_delete }),
        });
    },

    flagMessage: async (id: string, is_flagged: boolean, flag_reason?: string) => {
        return apiRequest(`/api/admin/messages/${id}/flag`, {
            method: 'PATCH',
            body: JSON.stringify({ is_flagged, flag_reason }),
        });
    },

    // ==================== 操作日志 ====================

    getAdminLogs: async (params?: {
        page?: number;
        limit?: number;
        action_type?: string;
        target_type?: string;
        admin_id?: string;
    }) => {
        const queryString = new URLSearchParams(cleanParams(params || {})).toString();
        return apiRequest<{
            logs: AdminTypes.AdminLog[];
            pagination: AdminTypes.Pagination;
        }>(`/api/admin/logs?${queryString}`);
    },

    // ==================== 数据报表 ====================

    getReports: async (params?: { timeRange?: string }) => {
        const queryString = new URLSearchParams(cleanParams(params || {})).toString();
        return apiRequest<{
            salesTrend: any[];
            userGrowth: any[];
            categoryDistribution: any[];
            topProducts: AdminTypes.AdminProduct[];
            topUsers: any[];
        }>(`/api/admin/reports?${queryString}`);
    },

    // ==================== 系统设置 ====================

    getSettings: async () => {
        return apiRequest<{ settings: AdminTypes.SystemSetting[] }>('/api/admin/settings');
    },

    updateSetting: async (setting_key: string, setting_value: string, description?: string) => {
        return apiRequest('/api/admin/settings', {
            method: 'PUT',
            body: JSON.stringify({ setting_key, setting_value, description }),
        });
    },

    batchUpdateSettings: async (settings: Array<{ setting_key: string; setting_value: string; description?: string }>) => {
        return apiRequest('/api/admin/settings/batch', {
            method: 'POST',
            body: JSON.stringify({ settings }),
        });
    },

    // ==================== 实名认证 / 推广 ====================

    getVerifications: async (status: 'pending' | 'approved' | 'rejected' = 'pending') => {
        return apiRequest<{ items: AdminTypes.IdentityVerification[] }>(`/api/admin/verifications?status=${status}`);
    },

    decideVerification: async (id: string, decision: 'approved' | 'rejected', reason?: string) => {
        return apiRequest(`/api/admin/verifications/${id}/decide`, {
            method: 'POST',
            body: JSON.stringify({ decision, reason }),
        });
    },

    grantPromotion: async (productId: string, hours: number) => {
        return apiRequest('/api/admin/promotions/grant', {
            method: 'POST',
            body: JSON.stringify({ productId, hours }),
        });
    },

    // ==================== 批发 ====================

    getMissingTranslations: async () => {
        return apiRequest<{ remaining: number }>('/api/admin/batch-translate');
    },

    translateMissing: async () => {
        return apiRequest<{ translated: number; failed: number; remaining: number }>('/api/admin/batch-translate', { method: 'POST' });
    },

    getUserReports: async (status: 'open' | 'closed' = 'open') => {
        return apiRequest<{ reports: AdminTypes.UserReport[] }>(`/api/admin/user-reports?status=${status}`);
    },

    decideUserReport: async (id: string, status: 'resolved' | 'dismissed' | 'open', note?: string) => {
        return apiRequest(`/api/admin/user-reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status, note }) });
    },

    getWholesale: async (ask: AdminTypes.WholesaleAsk, page = 1) => {
        const by = new URLSearchParams(Object.entries({ ...ask, page: String(page) }).filter(([, v]) => v !== undefined) as [string, string][]);
        return apiRequest<AdminTypes.WholesaleStock>(`/api/admin/mayoreo/products?${by}`);
    },
    getWholesaleByCode: async (codes: string[]) => {
        return apiRequest<{ ready: boolean; products: AdminTypes.WholesaleProduct[] }>(`/api/admin/mayoreo/products?codes=${encodeURIComponent(codes.join(','))}`);
    },
    findKnownWholesale: async (refs: string[]) => {
        return apiRequest<{ found: AdminTypes.KnownWholesale[] }>('/api/admin/mayoreo/known', { method: 'POST', body: JSON.stringify({ refs }) });
    },
    sortWholesale: async () => {
        return apiRequest<{ changed: number; left: number }>('/api/admin/mayoreo/sort', { method: 'POST', body: '{}' });
    },

    saveWholesale: async (id: string | null, input: AdminTypes.WholesaleInput) => {
        return apiRequest<AdminTypes.WholesaleProduct>(`/api/admin/mayoreo/products${id ? `/${id}` : ''}`, {
            method: id ? 'PUT' : 'POST',
            body: JSON.stringify(input),
        });
    },

    switchWholesale: async (id: string, change: AdminTypes.WholesaleChange) => {
        return apiRequest<AdminTypes.WholesaleProduct>(`/api/admin/mayoreo/products/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(change),
        });
    },

    /** The same change for everything these filters show; `count` is how many that were on the screen. */
    changeAllWholesale: async (where: AdminTypes.WholesaleAsk, count: number, change: AdminTypes.WholesaleChange) => {
        return apiRequest<{ changed: number }>('/api/admin/mayoreo/products', { method: 'PATCH', body: JSON.stringify({ where, count, ...change }) });
    },

    /** A piece of a supplier's file. `renew`: what is there already gets its names, prices and packing; `checked`: somebody has gone through the file. */
    importWholesale: async (products: AdminTypes.ImportProduct[], how: { renew?: boolean; checked?: boolean; stock?: boolean } = {}) => {
        return apiRequest<AdminTypes.ImportResult>('/api/admin/mayoreo/import', { method: 'POST', body: JSON.stringify({ products, ...how }) });
    },
    /** What of a warehouse is not in its new file: how many, or (`really`) all of it sold out. */
    absentWholesale: async (depot: string, refs: string[], really = false) => {
        return apiRequest<{ count: number }>('/api/admin/mayoreo/absent', { method: 'POST', body: JSON.stringify({ depot, refs, really }) });
    },
    /** New prices for everything the filters show: cost ÷ `by`. Without `really` only how many would change. */
    repriceWholesale: async (where: AdminTypes.WholesaleAsk, by: number, really = false) => {
        return apiRequest<{ changed: number }>('/api/admin/mayoreo/reprice', { method: 'POST', body: JSON.stringify({ where, by, really }) });
    },

    getWholesaleOrders: async (ask: { before?: string; q?: string } = {}) => {
        const by = new URLSearchParams(Object.entries(ask).filter((x): x is [string, string] => !!x[1]));
        return apiRequest<{ ready: boolean; orders: AdminTypes.WholesaleOrder[]; more: boolean }>(`/api/admin/mayoreo/orders?${by}`);
    },
    getWholesalePartners: async () => {
        return apiRequest<{ ready: boolean; partners: AdminTypes.WholesalePartner[]; next: string }>('/api/admin/mayoreo/partners');
    },
    changeWholesalePartner: async (id: string, change: { status?: 'active' | 'paused'; note?: string }) => {
        return apiRequest<{ success: boolean }>(`/api/admin/mayoreo/partners/${id}`, { method: 'PATCH', body: JSON.stringify(change) });
    },
    payWholesalePartner: async (id: string, payout: { orders: string[]; amount: number; note: string }) => {
        return apiRequest<{ amount: number }>(`/api/admin/mayoreo/partners/${id}/payout`, { method: 'POST', body: JSON.stringify(payout) });
    },
    countNewWholesaleOrders: async () => {
        return apiRequest<{ count: number }>('/api/admin/mayoreo/orders?count=new');
    },
    placeWholesaleOrder: async (order: { number: string; list: string; shop: string | null; city: string }) => {
        return apiRequest<AdminTypes.WholesaleOrder>('/api/admin/mayoreo/orders', { method: 'POST', body: JSON.stringify(order) });
    },
    updateWholesaleOrder: async (id: string, change: AdminTypes.WholesaleOrderChange & { seen?: string }) => {
        return apiRequest<AdminTypes.WholesaleOrder>(`/api/admin/mayoreo/orders/${id}`, { method: 'PATCH', body: JSON.stringify(change) });
    },
    deleteWholesaleOrder: async (id: string) => {
        return apiRequest<{ success: boolean }>(`/api/admin/mayoreo/orders/${id}`, { method: 'DELETE' });
    },

    getWholesaleChats: async (ask: { show?: 'open' | 'closed'; before?: string; q?: string } = {}) => {
        const by = new URLSearchParams(Object.entries(ask).filter((x): x is [string, string] => !!x[1]));
        return apiRequest<AdminTypes.ChatDesk>(`/api/admin/mayoreo/chats?${by}`);
    },
    countWaitingChats: async () => apiRequest<{ count: number }>('/api/admin/mayoreo/chats?count=waiting'),
    getWholesaleChat: async (id: string, after = 0) => apiRequest<AdminTypes.ChatOpened>(`/api/admin/mayoreo/chats/${id}?after=${after}`),
    /** The conversation about an order; begun now when the customer has none. */
    openWholesaleChat: async (order: string) => apiRequest<{ id: string }>('/api/admin/mayoreo/chats', { method: 'POST', body: JSON.stringify({ order }) }),
    answerWholesaleChat: async (id: string, said: { mark: string; text: string; zh?: string | null; photo?: string; about?: string | null }) =>
        apiRequest<{ message: DeskMessage; chat: DeskChat }>(`/api/admin/mayoreo/chats/${id}/messages`, { method: 'POST', body: JSON.stringify(said) }),
    changeWholesaleChat: async (id: string, change: AdminTypes.ChatChange) => apiRequest<DeskChat>(`/api/admin/mayoreo/chats/${id}`, { method: 'PATCH', body: JSON.stringify(change) }),
    deleteWholesaleChat: async (id: string) => apiRequest<{ success: boolean }>(`/api/admin/mayoreo/chats/${id}`, { method: 'DELETE' }),
    /** `message`: what a customer wrote; its translation is kept. */
    translateChat: async (text: string, to: ChatLang, message?: number) => apiRequest<{ text: string; sure: boolean }>('/api/admin/mayoreo/chats/translate', { method: 'POST', body: JSON.stringify({ text, to, message }) }),
    watchWholesaleChats: async (on: boolean, language: 'es' | 'zh') => apiRequest<{ watching: boolean }>('/api/admin/mayoreo/chats/watch', { method: 'PUT', body: JSON.stringify({ on, language }) }),

    getPages: async () => apiRequest<{ ready: boolean; pages: AdminTypes.SitePage[] }>('/api/admin/pages'),
    savePage: async (page: AdminTypes.SitePageInput, id?: string) => apiRequest<{ page: AdminTypes.SitePage }>(`/api/admin/pages${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(page) }),
    deletePage: async (id: string) => apiRequest<{ success: boolean }>(`/api/admin/pages/${id}`, { method: 'DELETE' }),
    previewPage: async (page: AdminTypes.SitePageInput) => apiRequest<PageView>('/api/admin/pages/preview', { method: 'POST', body: JSON.stringify(page) }),
    chinesePage: async (page: AdminTypes.SitePageInput) => apiRequest<PageView>('/api/admin/pages/chinese', { method: 'POST', body: JSON.stringify(page) }),
    draftPage: async (kind: AdminTypes.SitePage['kind'], subject: string) => apiRequest<{ draft: Partial<AdminTypes.SitePageInput> }>('/api/admin/pages/draft', { method: 'POST', body: JSON.stringify({ kind, subject }) }),
    getHotWords: async () => apiRequest<AdminTypes.HotWords>('/api/admin/hot-words'),
    getPromos: async () => apiRequest<AdminTypes.PromoDesk>('/api/admin/promo'),
    savePromos: async (promos: PromoInput[]) => apiRequest<AdminTypes.PromoDesk & { added: number; changed: number }>('/api/admin/promo', { method: 'POST', body: JSON.stringify({ promos }) }),
    deletePromo: async (id: string) => apiRequest<{ success: boolean }>(`/api/admin/promo/${id}`, { method: 'DELETE' }),
    getBuyRequests: async () => apiRequest<{ ready: boolean; requests: AdminTypes.BuyRequest[] }>('/api/admin/busco'),
    changeBuyRequest: async (id: string, change: { status?: AdminTypes.BuyRequest['status']; told?: true }) => apiRequest<{ success: boolean }>(`/api/admin/busco/${id}`, { method: 'PATCH', body: JSON.stringify(change) }),

    deleteWholesale: async (id: string) => {
        return apiRequest(`/api/admin/mayoreo/products/${id}`, { method: 'DELETE' });
    },

    suggestWholesale: async (input: { note: string; image?: string }) => {
        return apiRequest<AdminTypes.WholesaleSuggestion>('/api/admin/mayoreo/suggest', {
            method: 'POST',
            body: JSON.stringify(input),
        });
    },

    // ==================== 数据分析 ====================

    getNumbers: async (days: number, side: AdminTypes.NumbersSide) => {
        return apiRequest<AdminTypes.Numbers>(`/api/admin/numbers?days=${days}&side=${side}`);
    },
    getChatGPTNumbers: async (days: number) => {
        return apiRequest<AdminTypes.ChatGPTNumbers>(`/api/admin/numbers/chatgpt?days=${days}`);
    },

    // ==================== 支付状态 ====================

    getStripeStatus: async () => {
        return apiRequest<AdminTypes.StripeStatus>('/api/admin/stripe-status');
    },

    // ==================== AI 状态 ====================

    getAiStatus: async () => {
        return apiRequest<AdminTypes.AiStatus>('/api/admin/ai-status');
    },

    /** With a photo: what the model sees in it, the way sellers get it answered. */
    testAiModel: async (model: string, photo?: string, think?: boolean) => {
        return apiRequest<AdminTypes.AiTest>('/api/admin/ai-test', { method: 'POST', body: JSON.stringify({ model, photo, think }) });
    },
};
