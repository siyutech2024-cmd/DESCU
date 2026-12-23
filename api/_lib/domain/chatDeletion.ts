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

/** The new value of `deleted_by` once this person deletes the chat. */
export const withCleared = (deletedBy: readonly string[] | null | undefined, userId: string, at: string): string[] =>
    [...(deletedBy ?? []).filter(entry => entry !== userId && !entry.startsWith(userId + MARK)), userId + MARK + at];

/** Whether a message is still there for someone who deleted the chat at `cleared`. */
export const isAfter = (createdAt: string, cleared: string | null | undefined): boolean => !cleared || Date.parse(createdAt) > Date.parse(cleared);
