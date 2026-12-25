import React, { useState, useEffect } from 'react';
import { adminApi, AdminApiError, getAdminErrorMessage } from '../services/adminApi';
import { AdminProduct } from '../types/admin';
import { ErrorBanner } from '../components/ErrorBanner';
import { showToast } from '../utils/toast';
import { api, ApiError, getAccessToken } from '@/lib/api/client';
import { CheckCircle, XCircle, Eye, Package, Sparkles, AlertTriangle } from 'lucide-react';
import { REASON_NAMES, withReason, type ReviewReason } from '../../../api/_lib/domain/reviewReasons';

export const ProductReview: React.FC = () => {
    const [total, setTotal] = useState(0);
    const [products, setProducts] = useState<AdminProduct[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [selectedProduct, setSelectedProduct] = useState<AdminProduct | null>(null);
    const [reviewNote, setReviewNote] = useState('');
    const [processing, setProcessing] = useState(false);

    const latest = React.useRef(0);
    const cancelPending = React.useCallback(() => { latest.current++; }, []);
    const fetchPendingProducts = React.useCallback(async () => {
        const request = ++latest.current;
        setLoading(true);
        setLoadError(null);
        try {
            const res = await adminApi.getProducts({
                page,
                limit: 20,
                status: 'pending_review'
            });
            if (request !== latest.current) return;
            setProducts(res.data?.products ?? []);
            setTotal(res.data?.pagination?.total ?? 0);
            const pages = Math.max(1, res.data?.pagination?.totalPages ?? 1);
            setTotalPages(pages);
            if (page > pages) setPage(pages);
        } catch (error) {
            if (request !== latest.current) return;
            console.error(error);
            const message = getAdminErrorMessage(error, '加载待审核商品失败');
            setLoadError(message);
            showToast.error(`加载待审核商品失败: ${message}`);
        } finally {
            if (request === latest.current) setLoading(false);
        }
    }, [page]);

    useEffect(() => {
        fetchPendingProducts();
        return cancelPending;
    }, [cancelPending, fetchPendingProducts]);

    const [reason, setReason] = useState<ReviewReason | null>(null);
    const handleReview = async (productId: string, approve: boolean) => {
        setProcessing(true);
        try {
            // 更新商品状态
            // adminApi throws on failure, so reaching the next line means success.
            await adminApi.updateProduct(productId, {
                status: approve ? 'active' : 'inactive',
                // The seller reads the reason in their own language; what is typed here stays in the back office.
                review_note: approve ? reviewNote || '审核通过' : reason ? withReason(reason, reviewNote) : reviewNote || '审核未通过'
            });

            showToast.success(approve ? '商品已通过审核' : '商品已拒绝');
            setReviewNote('');
            setReason(null);
            setSelectedProduct(null);
            fetchPendingProducts();
        } catch (error: any) {
            console.error('审核失败:', error);
            showToast.error(getAdminErrorMessage(error, '审核操作失败'));
            if (error instanceof AdminApiError && error.status === 409) {
                setSelectedProduct(null);
                setReviewNote('');
                fetchPendingProducts();
            }
        } finally {
            setProcessing(false);
        }
    };

    const handleBatchApprove = async () => {
        if (!confirm(`确定要批量通过 ${products.length} 个待审核商品吗？`)) return;

        setProcessing(true);
        try {
            // 并行处理，并逐个检查结果（adminApi 失败时会抛出）
            const results = await Promise.allSettled(products.map(product =>
                adminApi.updateProduct(product.id, {
                    status: 'active',
                    review_note: '批量审核通过'
                })
            ));

            const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
            const succeeded = results.length - failed.length;
            if (failed.length > 0) {
                console.error('部分审核失败:', failed.map(f => f.reason));
                showToast.error(`有 ${failed.length} 个商品审核失败: ${getAdminErrorMessage(failed[0].reason)}`);
            }
            if (succeeded > 0) {
                showToast.success(`已批量通过 ${succeeded} 个商品`);
            }
            fetchPendingProducts();
        } catch (error: any) {
            showToast.error(getAdminErrorMessage(error, '批量审核失败'));
        } finally {
            setProcessing(false);
        }
    };

    const handleAiAudit = async () => {
        if (!confirm(`每次最多检查 50 个待审核商品。安全且分类正确的商品将自动通过，有风险的将被标记。\n确定开始吗？`)) return;

        setProcessing(true);

        try {
            // 使用与 adminApi 相同的方式获取 token
            const token = await getAccessToken();

            if (!token) {
                throw new Error('登录已过期，请重新登录');
            }

            // 调用后端 AI 审核 API
            let data: any;
            try {
                data = await api.post<any>('/api/admin/trigger-review', undefined, { auth: 'required' });
            } catch (err) {
                if (err instanceof ApiError) {
                    const body = err.body as any;
                    throw new Error(body?.message || body?.error || 'AI审核失败');
                }
                throw err;
            }

            const { stats } = data;
            if (stats.errors) showToast.error(`审核出现 ${stats.errors} 次错误，请刷新后核对结果`);
            else showToast.success(
                `审核完成: 自动通过 ${stats.approved} 个，分类纠正 ${stats.categoryCorrected} 个，标记需人工复核 ${stats.flagged} 个`
            );
            fetchPendingProducts();
        } catch (error: any) {
            console.error("AI Audit Error", error);
            showToast.error(error.message || "AI 审核过程中发生错误");
        } finally {
            setProcessing(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                    <h1 className="text-3xl font-black text-gray-900">商品审核</h1>
                    <p className="text-gray-600 mt-1">审核待发布的商品</p>
                </div>
                {products.length > 0 && (
                    <div className="flex items-center gap-3 flex-wrap">
                        <button
                            onClick={handleBatchApprove}
                            disabled={processing}
                            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
                        >
                            批量通过全部
                        </button>
                        <button
                            onClick={handleAiAudit}
                            disabled={processing}
                            className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 flex items-center gap-2"
                        >
                            <Sparkles size={16} />
                            AI 智能审核
                        </button>
                    </div>
                )}
            </div>

            {/* Stats */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white rounded-xl p-6 shadow-sm border">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-sm text-gray-600">待审核</p>
                            <p className="text-3xl font-bold text-yellow-600 mt-2">
                                {loading || loadError ? "—" : total}
                            </p>
                        </div>
                        <Package className="w-12 h-12 text-yellow-600 opacity-20" />
                    </div>
                </div>
            </div>

            {/* Product List */}
            <div className="bg-white rounded-xl shadow-sm border">
                {loading ? (
                    <div className="p-12 text-center text-gray-500">加载中...</div>
                ) : loadError ? (
                    <div className="p-6">
                        <ErrorBanner message={loadError} onRetry={fetchPendingProducts} />
                    </div>
                ) : products.length === 0 ? (
                    <div className="p-12 text-center">
                        <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4 opacity-50" />
                        <h3 className="text-lg font-semibold text-gray-900 mb-2">审核完成！</h3>
                        <p className="text-gray-600">当前没有待审核的商品</p>
                    </div>
                ) : (
                    <div className="divide-y">
                        {products.map((product) => (
                            <div key={product.id} className="p-6 hover:bg-gray-50 transition-colors">
                                <div className="flex gap-6">
                                    {/* Image */}
                                    <img
                                        src={product.images?.[0] || 'https://via.placeholder.com/120'}
                                        alt={product.title}
                                        className="w-32 h-32 rounded-lg object-cover border"
                                    />

                                    {/* Content */}
                                    <div className="flex-1">
                                        <h3 className="text-lg font-bold text-gray-900 mb-2">
                                            {product.title}
                                        </h3>
                                        <p className="text-sm text-gray-600 mb-3 line-clamp-2">
                                            {product.description}
                                        </p>
                                        <div className="flex items-center gap-4 text-sm text-gray-600">
                                            <span className="font-semibold text-orange-600">
                                                ${product.price} {product.currency || 'MXN'}
                                            </span>
                                            <span>分类: {product.category}</span>
                                            <span>卖家: {product.seller_name}</span>
                                        </div>
                                        {/* AI审核结果显示 */}
                                        {product.review_note && /^\[(AI标记|规则审核)/.test(product.review_note) && (
                                            <div className="flex items-center gap-2 mt-2 text-red-600 bg-red-50 px-3 py-1 rounded-lg">
                                                <AlertTriangle className="w-4 h-4" />
                                                <span className="text-xs font-medium">
                                                    {product.review_note.replace(/^\[[^\]]+\]\s*/, '') || '需人工复核'}
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Actions */}
                                    <div className="flex flex-col gap-2">
                                        <button
                                            onClick={() => setSelectedProduct(product)}
                                            className="px-4 py-2 border rounded-lg hover:bg-gray-50 flex items-center gap-2"
                                        >
                                            <Eye className="w-4 h-4" />
                                            查看详情
                                        </button>
                                        <button
                                            onClick={() => handleReview(product.id, true)}
                                            disabled={processing}
                                            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 flex items-center gap-2"
                                        >
                                            <CheckCircle className="w-4 h-4" />
                                            通过
                                        </button>
                                        <button
                                            onClick={() => {
                                                setSelectedProduct(product);
                                            }}
                                            disabled={processing}
                                            className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
                                        >
                                            <XCircle className="w-4 h-4" />
                                            拒绝
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="px-6 py-4 border-t bg-gray-50 flex items-center justify-between">
                        <span className="text-sm text-gray-600">
                            第 {page} 页，共 {totalPages} 页
                        </span>
                        <div className="flex gap-2">
                            <button
                                disabled={page === 1}
                                onClick={() => setPage(p => p - 1)}
                                className="px-4 py-2 border rounded-lg hover:bg-white disabled:opacity-50"
                            >
                                上一页
                            </button>
                            <button
                                disabled={page === totalPages}
                                onClick={() => setPage(p => p + 1)}
                                className="px-4 py-2 border rounded-lg hover:bg-white disabled:opacity-50"
                            >
                                下一页
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Review Modal */}
            {
                selectedProduct && (
                    <div className="fixed inset-0 !mt-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                        <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                            <div className="p-6 border-b">
                                <h2 className="text-2xl font-bold">商品详情审核</h2>
                            </div>

                            <div className="p-6 space-y-4">
                                <div>
                                    <h3 className="font-semibold mb-2">{selectedProduct.title}</h3>
                                    <p className="text-gray-600">{selectedProduct.description}</p>
                                </div>

                                {selectedProduct.images && selectedProduct.images.length > 0 && (
                                    <div className="grid grid-cols-3 gap-4">
                                        {selectedProduct.images.map((img, idx) => (
                                            <img
                                                key={idx}
                                                src={img}
                                                alt={`商品图片 ${idx + 1}`}
                                                className="w-full h-32 object-cover rounded-lg border"
                                            />
                                        ))}
                                    </div>
                                )}

                                <div>
                                    <p id="why" className="mb-2 text-sm font-medium text-gray-700">拒绝的原因（卖家会看到）</p>
                                    <div role="group" aria-labelledby="why" className="flex flex-wrap gap-2">
                                        {(Object.keys(REASON_NAMES) as ReviewReason[]).map(r => (
                                            <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(reason === r ? null : r)} className={`min-h-[44px] rounded-full border px-4 text-sm font-bold ${reason === r ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-800 hover:border-gray-900'}`}>{REASON_NAMES[r]}</button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        审核备注（可选，只有后台能看到）
                                    </label>
                                    <textarea
                                        value={reviewNote}
                                        onChange={(e) => setReviewNote(e.target.value)}
                                        placeholder="输入审核备注..."
                                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                                        rows={3}
                                    />
                                </div>
                            </div>

                            <div className="p-6 border-t flex gap-3">
                                <button
                                    onClick={() => {
                                        setSelectedProduct(null);
                                        setReviewNote('');
                                        setReason(null);
                                    }}
                                    className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50"
                                >
                                    取消
                                </button>
                                <button
                                    onClick={() => handleReview(selectedProduct.id, false)}
                                    disabled={processing || (!reason && !reviewNote.trim())}
                                    className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
                                >
                                    拒绝
                                </button>
                                <button
                                    onClick={() => handleReview(selectedProduct.id, true)}
                                    disabled={processing}
                                    className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
                                >
                                    通过
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }
        </div >
    );
};
