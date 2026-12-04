import { AdminProduct } from '../types/admin';

export const exportToCSV = (products: AdminProduct[], filename: string = 'products') => {
    // 准备导出数据
    const exportData = products.map(product => ({
        '商品ID': product.id,
        '标题': product.title,
        '描述': product.description || '',
        '价格': product.price,
        '币种': product.currency || 'MXN',
        '分类': getCategoryName(product.category),
        '配送方式': getDeliveryType(product.delivery_type),
        '位置': product.location_name || '',
        '卖家姓名': product.seller_name || '',
        '卖家邮箱': product.seller_email || '',
        '状态': getStatusName(product.status),
        '是否推荐': product.is_promoted ? '是' : '否',
        '浏览量': product.views_count || 0,
        '举报次数': product.reported_count || 0,
        '创建时间': product.created_at ? new Date(product.created_at).toLocaleString('zh-CN') : '',
        '更新时间': product.updated_at ? new Date(product.updated_at).toLocaleString('zh-CN') : '',
    }));

    const timestamp = new Date().toISOString().split('T')[0];
    downloadCsv(exportData, `${filename}_${timestamp}.csv`);
};

/** Quote one CSV cell (RFC 4180) and neutralise spreadsheet formulas (=, +, -, @ at the start). */
export const csvCell = (value: unknown): string => {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows: Record<string, unknown>[]): string => {
    if (rows.length === 0) return '';
    const headers = Object.keys(rows[0]);
    const lines = [headers.map(csvCell).join(','), ...rows.map(r => headers.map(h => csvCell(r[h])).join(','))];
    return lines.join('\r\n');
};

/** Download as a UTF-8 CSV with BOM, so Excel shows accents and Chinese correctly. */
const downloadCsv = (rows: Record<string, unknown>[], filename: string) => {
    const blob = new Blob(['\uFEFF' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// 辅助函数
const getCategoryName = (category: string): string => {
    const categoryMap: { [key: string]: string } = {
        'electronics': '电子产品',
        'furniture': '家具',
        'clothing': '服装',
        'books': '图书',
        'sports': '运动',
        'vehicles': '车辆',
        'real_estate': '房产',
        'services': '服务',
        'other': '其他'
    };
    return categoryMap[category] || category;
};

const getDeliveryType = (type: string): string => {
    const typeMap: { [key: string]: string } = {
        'meetup': '见面交易',
        'shipping': '快递配送',
        'both': '两者皆可'
    };
    return typeMap[type] || type;
};

const getStatusName = (status: string): string => {
    const statusMap: { [key: string]: string } = {
        'active': '在售',
        'inactive': '已下架',
        'pending_review': '待审核',
        'deleted': '已删除'
    };
    return statusMap[status] || status;
};
