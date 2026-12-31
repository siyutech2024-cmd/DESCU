type Library = typeof import('web-push');

/**
 * The library that takes notices to browsers. Since version 4 it only has named exports, while its types still describe version 3,
 * where everything hung on the default one: asked for that, every notice failed without a word. Both are understood here.
 */
export const webPush = async (): Promise<Pick<Library, 'sendNotification'>> => {
    const library = await import('web-push') as Library & { default?: Library };
    return typeof library.sendNotification === 'function' ? library : library.default!;
};
