import { DescuLogo } from '@/components/DescuLogo';
import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
    LayoutDashboard,
    Package,
    Users,
    MessageSquare,
    BarChart3,
    Settings,
    LogOut,
    ChevronLeft,
    Shield,
    CheckCircle,
    ShoppingBag,
    Banknote,
    BadgeCheck,
    Boxes,
    ClipboardList,
    Headphones,
    Flag,
    Megaphone,
    Handshake,
    TrendingUp,
    FileText,
    Flame,
    Search,
    Tag,
} from 'lucide-react';
import { AdminLanguageSwitch } from '../i18n';

import { adminApi } from '../services/adminApi';

interface AdminSidebarProps {
    isCollapsed: boolean;
    onToggleCollapse: () => void;
    onLogout: () => void;
}

/** The desk of wholesale says how many customers wait whenever that changes. */
export const WAITING_CHATS = 'descu:waiting-chats';

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
    isCollapsed,
    onToggleCollapse,
    onLogout
}) => {
    const location = useLocation();
    const [pendingReviewsCount, setPendingReviewsCount] = useState<number>(0);
    const [pendingVerifications, setPendingVerifications] = useState<number>(0);
    const [openReports, setOpenReports] = useState<number>(0);
    const [newWholesale, setNewWholesale] = useState<number>(0);
    /** Wholesale customers who wait for an answer. */
    const [waitingChats, setWaitingChats] = useState<number>(0);
    useEffect(() => {
        const hear = (e: Event) => setWaitingChats((e as CustomEvent<number>).detail);
        window.addEventListener(WAITING_CHATS, hear);
        return () => window.removeEventListener(WAITING_CHATS, hear);
    }, []);
    /** Deals that wait for a person. */
    const [deals, setDeals] = useState({ disputes: 0, payouts: 0, refunds: 0 });

    const isActive = (path: string) => {
        return location.pathname === `/admin/${path}` || location.pathname.startsWith(`/admin/${path}/`);
    };

    // 获取待审核商品数量
    useEffect(() => {
        const fetchPendingCount = async () => {
            try {
                const response = await adminApi.getProducts({
                    status: 'pending_review',
                    limit: 1,
                    page: 1
                });

                if (response.data && response.data.pagination) {
                    setPendingReviewsCount(response.data.pagination.total);
                }
            } catch (error) {
                console.error('获取待审核数量失败', error);
            }
        };

        const fetchPendingVerifications = async () => {
            try {
                const res = await adminApi.getVerifications('pending');
                setPendingVerifications(res.data?.items?.length ?? 0);
            } catch { /* table may not exist yet */ }
        };

        const fetchOpenReports = async () => {
            try {
                const res = await adminApi.getUserReports('open');
                setOpenReports(res.data?.reports?.length ?? 0);
            } catch { /* shown on its own page */ }
        };

        const fetchNewWholesale = async () => {
            try {
                const res = await adminApi.countNewWholesaleOrders();
                setNewWholesale(res.data?.count ?? 0);
            } catch { /* shown on its own page */ }
        };

        const fetchWaitingChats = async () => {
            try {
                const res = await adminApi.countWaitingChats();
                setWaitingChats(res.data?.count ?? 0);
            } catch { /* shown on its own page */ }
        };

        const fetchDeals = async () => {
            try {
                const { data } = await adminApi.getAttention();
                if (data) setDeals(data);
            } catch { /* shown on their own pages */ }
        };

        const refresh = () => { fetchPendingCount(); fetchPendingVerifications(); fetchOpenReports(); fetchNewWholesale(); fetchWaitingChats(); fetchDeals(); };
        refresh();
        const interval = setInterval(refresh, 60000); // 每分钟刷新
        return () => clearInterval(interval);
    }, []);

    const menuItems = [
        {
            section: '内容管理',
            items: [
                {
                    path: 'dashboard',
                    icon: LayoutDashboard,
                    label: '仪表板',
                    color: 'text-blue-600'
                },
                {
                    path: 'numbers',
                    icon: TrendingUp,
                    label: '数据分析',
                    color: 'text-pink-600'
                },
                {
                    path: 'products',
                    icon: Package,
                    label: '商品管理',
                    color: 'text-purple-600'
                },
                {
                    path: 'users',
                    icon: Users,
                    label: '用户管理',
                    color: 'text-green-600'
                },
                {
                    path: 'messages',
                    icon: MessageSquare,
                    label: '对话监控',
                    color: 'text-orange-600'
                },
                {
                    path: 'reviews',
                    icon: CheckCircle,
                    label: '商品审核',
                    color: 'text-yellow-600',
                    badge: pendingReviewsCount > 0 ? String(pendingReviewsCount) : undefined
                },
                {
                    path: 'verifications',
                    icon: BadgeCheck,
                    label: '实名认证',
                    color: 'text-blue-600',
                    badge: pendingVerifications > 0 ? String(pendingVerifications) : undefined
                },
                {
                    path: 'user-reports',
                    icon: Flag,
                    label: '用户举报',
                    color: 'text-red-600',
                    badge: openReports > 0 ? String(openReports) : undefined
                },
            ]
        },
        {
            section: '批发',
            items: [
                {
                    path: 'mayoreo-chats',
                    icon: Headphones,
                    label: '批发客服',
                    color: 'text-pink-600',
                    badge: waitingChats > 0 ? String(waitingChats) : undefined
                },
                {
                    path: 'mayoreo-orders',
                    icon: ClipboardList,
                    label: '批发订单',
                    color: 'text-pink-600',
                    badge: newWholesale > 0 ? String(newWholesale) : undefined
                },
                {
                    path: 'mayoreo',
                    icon: Boxes,
                    label: '批发商品',
                    color: 'text-pink-600'
                },
                {
                    path: 'mayoreo-socios',
                    icon: Handshake,
                    label: '批发分销',
                    color: 'text-pink-600'
                },
                {
                    path: 'mayoreo-promo',
                    icon: Megaphone,
                    label: '批发推广',
                    color: 'text-pink-600'
                }
            ]
        },
        {
            section: '推广',
            items: [
                {
                    path: 'pages',
                    icon: FileText,
                    label: '文章和页面',
                    color: 'text-pink-600'
                },
                {
                    path: 'promo',
                    icon: Tag,
                    label: '促销页',
                    color: 'text-pink-600'
                },
                {
                    path: 'busco',
                    icon: Search,
                    label: '求购',
                    color: 'text-pink-600'
                },
                {
                    path: 'hot-words',
                    icon: Flame,
                    label: '热词',
                    color: 'text-pink-600'
                }
            ]
        },
        {
            section: '交易管理',
            items: [
                {
                    path: 'orders',
                    icon: ShoppingBag,
                    label: '全部订单',
                    color: 'text-blue-600'
                },
                {
                    path: 'payouts',
                    icon: Banknote,
                    label: '转账管理',
                    color: 'text-emerald-600',
                    badge: deals.payouts > 0 ? String(deals.payouts) : undefined
                },
                {
                    path: 'disputes',
                    icon: Shield,
                    label: '交易纠纷',
                    color: 'text-red-600',
                    badge: deals.disputes + deals.refunds > 0 ? String(deals.disputes + deals.refunds) : undefined
                }
            ]
        },
        {
            section: '系统管理',
            items: [
                {
                    path: 'reports',
                    icon: BarChart3,
                    label: '数据报表',
                    color: 'text-indigo-600'
                },
                {
                    path: 'settings',
                    icon: Settings,
                    label: '系统设置',
                    color: 'text-gray-600'
                },
            ]
        }
    ];

    return (
        <aside
            className={`${isCollapsed ? 'w-20' : 'w-64'
                } h-full bg-white border-r border-gray-200 flex flex-col transition-all duration-300`}
        >
            {/* Logo */}
            <div className="h-16 flex items-center justify-between px-4 border-b border-gray-200">
                {!isCollapsed && <div className="flex items-center gap-2"><DescuLogo /></div>}
                <button
                    type="button"
                    aria-label={isCollapsed ? '展开侧栏' : '收起侧栏'}
                    aria-expanded={!isCollapsed}
                    onClick={onToggleCollapse}
                    className={isCollapsed ? 'mx-auto group' : 'p-2 hover:bg-gray-100 rounded-lg transition-colors'}
                >
                    {isCollapsed ? <DescuLogo wordmark="hidden" /> : <ChevronLeft className="w-5 h-5" />}
                </button>
            </div>

            {/* Navigation */}
            <nav className="flex-1 overflow-y-auto py-4">
                {menuItems.map((section, sectionIndex) => (
                    <div key={sectionIndex} className="mb-6">
                        {!isCollapsed && (
                            <div className="px-4 mb-2">
                                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                                    {section.section}
                                </span>
                            </div>
                        )}
                        <div className="space-y-1 px-3">
                            {section.items.map((item) => {
                                const Icon = item.icon;
                                const active = isActive(item.path);

                                return (
                                    <Link
                                        key={item.path}
                                        to={`/admin/${item.path}`}
                                        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all group ${active
                                            ? 'bg-gradient-to-r from-orange-50 to-pink-50 text-orange-600 font-medium shadow-sm'
                                            : 'text-gray-700 hover:bg-gray-50'
                                            }`}
                                    >
                                        <Icon
                                            className={`w-5 h-5 ${active ? 'text-orange-600' : item.color
                                                } group-hover:scale-110 transition-transform`}
                                        />
                                        {!isCollapsed && (
                                            <span className="flex-1">{item.label}</span>
                                        )}
                                        {!isCollapsed && item.badge && (
                                            <span className="px-2 py-0.5 bg-red-500 text-white text-xs font-bold rounded-full">
                                                {item.badge}
                                            </span>
                                        )}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </nav>

            {/* Language + logout */}
            <div className="p-4 border-t border-gray-200 space-y-2">
                {!isCollapsed && <AdminLanguageSwitch className="w-full justify-center" />}
                <button
                    onClick={onLogout}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                    <LogOut className="w-5 h-5" />
                    {!isCollapsed && <span>退出登录</span>}
                </button>
            </div>
        </aside>
    );
};
