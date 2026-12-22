import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';

export interface AssistantSettings {
    enabled: boolean;
    /** Private: only the seller ever sees it. */
    floorPrice: number | null;
    answerQuestions: boolean;
    negotiate: boolean;
    meetupNote: string;
}
interface Assistants { available: boolean; assistants: Record<string, AssistantSettings> }

const key = (userId: string) => ['assistants', userId] as const;

export const saveAssistant = (productId: string, settings: AssistantSettings) =>
    api.put<{ assistant: AssistantSettings }>(`/api/products/${productId}/assistant`, settings, { auth: 'required' });

/** The seller's assistants by listing. `available` is false until the server has the feature switched on. */
export const useAssistants = (userId: string | undefined) => {
    const client = useQueryClient();
    const { data } = useQuery({
        queryKey: key(userId ?? ''),
        queryFn: () => api.get<Assistants>('/api/assistants', { auth: 'required' }),
        enabled: !!userId,
        staleTime: 60_000,
        retry: 0,
    });
    const remember = useCallback((productId: string, settings: AssistantSettings) => {
        client.setQueryData<Assistants>(key(userId ?? ''), old => ({ available: true, assistants: { ...(old?.assistants ?? {}), [productId]: settings } }));
    }, [client, userId]);
    return { available: data?.available ?? false, assistants: data?.assistants ?? {}, remember };
};
