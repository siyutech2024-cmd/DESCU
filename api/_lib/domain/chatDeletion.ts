/**
 * Deleting a chat is one-sided: the other person keeps it. `conversations.deleted_by` holds "<user id>@<time>" for
 * whoever deleted it. What was written up to that moment is gone for that person, and the chat is back in their list
 * as soon as something newer arrives. Entries without a time come from the first version of the app and mean nothing.
 */
const MARK = '@';

/** Up to when this person deleted the chat, or null. */
export const clearedAt = (deletedBy: readonly string[] | null | undefined, userId: string): string | null => {
    const time = (deletedBy ?? []).find(entry => entry.startsWith(userId + MARK))?.slice(userId.length + MARK.length);
    return time && !Number.isNaN(Date.parse(time)) ? time : null;
};

/**
 * Up to when a chat is gone for this person: they deleted it, or support took it down for both (`deleted_at`).
 * Whatever is written after that brings it back, without what was there before.
 */
export const goneUntil = (chat: { deleted_by?: readonly string[] | null; deleted_at?: unknown }, userId: string): string | null => {
    const own = clearedAt(chat.deleted_by, userId), all = typeof chat.deleted_at === 'string' && !Number.isNaN(Date.parse(chat.deleted_at)) ? chat.deleted_at : null;
    return own && all ? (Date.parse(own) > Date.parse(all) ? own : all) : own ?? all;
};

/** The new value of `deleted_by` once this person deletes the chat. */
export const withCleared = (deletedBy: readonly string[] | null | undefined, userId: string, at: string): string[] =>
    [...(deletedBy ?? []).filter(entry => entry !== userId && !entry.startsWith(userId + MARK)), userId + MARK + at];

/** The columns of a chat that support took down once somebody writes in it again: open for both, and what was before stays gone. */
export const revived = (chat: { user1_id: string; user2_id: string; deleted_by?: readonly string[] | null; deleted_at?: unknown }): { deleted_by: string[]; deleted_at: null } | null =>
    (chat.deleted_at ? { deleted_by: [chat.user1_id, chat.user2_id].reduce<string[]>((list, id) => withCleared(list, id, goneUntil(chat, id)!), [...(chat.deleted_by ?? [])]), deleted_at: null } : null);

/** Whether a message is still there for someone who deleted the chat at `cleared`. */
export const isAfter = (createdAt: string, cleared: string | null | undefined): boolean => !cleared || Date.parse(createdAt) > Date.parse(cleared);
