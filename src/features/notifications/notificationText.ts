import type { Language } from '@/types';
import { deviceZone } from '@/lib/datetime';
import { sayNotice } from '../../../api/_lib/domain/noticeWords';
import type { AppNotification } from './useNotifications';

/** Title and sentence of a notice in the reader's language, the same words as in the e-mail; what this version does not know keeps its stored title. */
export const notificationWords = (n: AppNotification, language: Language): { title: string; text: string } =>
    sayNotice(n.notification_type, n.data?.facts ? { ...n.data, facts: { ...n.data.facts, zone: deviceZone() } } : n.data, language) ?? { title: n.title, text: '' };
