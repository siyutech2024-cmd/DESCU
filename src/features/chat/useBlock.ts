import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { blockUser, getBlockedIds, unblockUser } from '@/services/moderationService';

/** Whether I blocked this person, and the way in and out of it. */
export const useBlock = (userId: string, otherId: string) => {
    const client = useQueryClient();
    const key = queryKeys.blocks(userId);
    const { data: ids = [] } = useQuery({ queryKey: key, queryFn: getBlockedIds, staleTime: 5 * 60_000 });
    const change = useMutation({
        mutationFn: (block: boolean) => (block ? blockUser(otherId) : unblockUser(otherId)),
        onSuccess: (_, block) => client.setQueryData<string[]>(key, (now = []) => (block ? [...new Set([...now, otherId])] : now.filter(id => id !== otherId))),
    });
    return { isBlocked: ids.includes(otherId), setBlocked: change.mutateAsync, busy: change.isPending };
};
