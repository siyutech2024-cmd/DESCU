/**
 * A folder on the computer, read file by file: with a hundred thousand pictures nothing is loaded before it is needed. Chrome and
 * Edge open it directly; elsewhere the browser hands over the list of its files.
 */
export interface FolderSource {
    name: string;
    /** Tables at the top of the folder: name and file. */
    tables: () => Promise<{ name: string; file: File }[]>;
    /** A file by its path below the folder; null when it is not there. */
    file: (path: string) => Promise<File | null>;
}

interface DirectoryHandle { name: string; kind: 'directory'; getDirectoryHandle: (name: string) => Promise<DirectoryHandle>; getFileHandle: (name: string) => Promise<{ getFile: () => Promise<File> }>; values: () => AsyncIterable<{ kind: string; name: string; getFile?: () => Promise<File> }> }
type Picker = (options?: object) => Promise<DirectoryHandle>;

export const canOpenFolders = (): boolean => typeof (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker === 'function';

export const openFolder = async (): Promise<FolderSource | null> => {
    let root: DirectoryHandle;
    try { root = await (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker({ id: 'mayoreo', mode: 'read' }); } catch (err) { if ((err as Error).name === 'AbortError') return null; throw err; }
    const folders = new Map<string, Promise<DirectoryHandle | null>>([['', Promise.resolve(root)]]);
    const folder = (path: string): Promise<DirectoryHandle | null> => {
        let found = folders.get(path);
        if (!found) {
            const cut = path.lastIndexOf('/');
            found = folder(cut < 0 ? '' : path.slice(0, cut)).then(up => up?.getDirectoryHandle(path.slice(cut + 1)).catch(() => null) ?? null);
            folders.set(path, found);
        }
        return found;
    };
    return {
        name: root.name,
        tables: async () => { const all = []; for await (const f of root.values()) if (f.kind === 'file' && /\.csv$/i.test(f.name) && !f.name.startsWith('.')) all.push({ name: f.name, file: await f.getFile!() }); return all; },
        file: async path => { const cut = path.lastIndexOf('/'), dir = await folder(cut < 0 ? '' : path.slice(0, cut)); return dir ? dir.getFileHandle(path.slice(cut + 1)).then(h => h.getFile(), () => null) : null; },
    };
};

/** From <input type="file" webkitdirectory>. */
export const listedFolder = (files: File[]): FolderSource => {
    const below = (f: File) => (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name, by = new Map(files.map(f => [below(f), f]));
    return {
        name: files[0]?.webkitRelativePath.split('/')[0] ?? '', file: async path => by.get(path) ?? null,
        tables: async () => files.filter(f => /\.csv$/i.test(f.name) && !below(f).includes('/')).map(file => ({ name: file.name, file })),
    };
};
