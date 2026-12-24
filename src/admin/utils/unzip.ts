/** Opens a .zip in the browser: enough for a folder of pictures and a data file, without a library. */
const u16 = (v: DataView, at: number) => v.getUint16(at, true);
const u32 = (v: DataView, at: number) => v.getUint32(at, true);
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', json: 'application/json', csv: 'text/csv' };

export const unzip = async (zip: Blob): Promise<File[]> => {
    const bytes = await zip.arrayBuffer();
    const view = new DataView(bytes);
    // The index is at the end, after which only a comment may follow.
    let end = bytes.byteLength - 22;
    while (end >= 0 && u32(view, end) !== 0x06054b50) end--;
    if (end < 0) throw new Error('这个压缩包打不开');
    const files: File[] = [];
    let at = u32(view, end + 16);
    for (let n = u16(view, end + 10); n > 0; n--) {
        if (u32(view, at) !== 0x02014b50) throw new Error('这个压缩包打不开');
        const method = u16(view, at + 10), size = u32(view, at + 20), nameLength = u16(view, at + 28), start = u32(view, at + 42);
        const name = new TextDecoder().decode(new Uint8Array(bytes, at + 46, nameLength)).split('/').pop() ?? '';
        at += 46 + nameLength + u16(view, at + 30) + u16(view, at + 32);
        const type = TYPES[name.split('.').pop()?.toLowerCase() ?? ''];
        if (!name || name.startsWith('.') || !type) continue;
        // The entry repeats its header; the lengths of name and extra field there are the ones that count.
        const data = start + 30 + u16(view, start + 26) + u16(view, start + 28);
        const packed = new Blob([new Uint8Array(bytes, data, size)]);
        const content = method === 0 ? packed : await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
        files.push(new File([content], name, { type }));
    }
    return files;
};
