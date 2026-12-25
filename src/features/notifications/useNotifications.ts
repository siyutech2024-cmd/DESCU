import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';

export interface AppNotification {
    id: string;
    notification_type: string;
    title: string;
    body: string;
    data: Record<string, any> | null;
    related_product_id: string | null;
    related_conversation_id: string | null;
    related_order_id?: string | null;
    is_read: boolean;
    created_at: string;
}

interface NoticeList { notifications: AppNotification[]; unread: number }
const KEY = ['notifications'] as const;

/** Unread count for the badge: polled every minute while signed in, and on focus. */
export const useUnreadNotifications = (enabled: boolean) => {
    const qc = useQueryClient();
    const { data = 0 } = useQuery({
        queryKey: [...KEY, 'unread'],
        queryFn: async () => {
            const { unread = 0 } = await api.get<{ unread: number }>('/api/notifications/unread-count', { auth: 'required' });
            // The list on the page knows of fewer, or of some that were read elsewhere: it is read again.
            const list = qc.getQueryData<NoticeList>([...KEY, 'list']);
            if (list && list.unread !== unread) void qc.invalidateQueries({ queryKey: [...KEY, 'list'] });
            return unread;
        },
        enabled,
        refetchInterval: 60_000,
        staleTime: 30_000,
    });
    return enabled ? data : 0;
};

export const useNotificationList = (enabled: boolean) =>
    useQuery({
        queryKey: [...KEY, 'list'],
        queryFn: () => api.get<NoticeList>('/api/notifications', { auth: 'required' }),
        enabled,
    });

export const useMarkAllRead = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: () => api.post('/api/notifications/read', { all: true }, { auth: 'required' }),
        onSuccess: () => {
            qc.setQueryData([...KEY, 'unread'], 0);
            qc.invalidateQueries({ queryKey: [...KEY, 'list'] });
        },
    });
};
