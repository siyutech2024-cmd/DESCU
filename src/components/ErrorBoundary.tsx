import { Component, ErrorInfo, ReactNode } from "react";
import { Button } from '@/components/ui/primitives';

/** Outside the language provider on purpose: it must work when anything inside has failed. */
const TEXT: Record<string, { title: string; body: string; action: string }> = {
    es: { title: 'Algo falló.', body: 'No perdiste nada. Vuelve a cargar la página para seguir.', action: 'Cargar de nuevo' },
    en: { title: 'Something went wrong.', body: 'Nothing was lost. Reload the page to continue.', action: 'Reload' },
    zh: { title: '出了点问题。', body: '内容没有丢失，重新加载页面就能继续。', action: '重新加载' },
};

interface Props {
    children: ReactNode;
}

interface State {
    hasError: boolean;
    error?: Error;
}

const RELOAD_KEY = 'chunk_reload';
const isStaleChunkError = (error: Error): boolean =>
    /Failed to fetch dynamically imported module|Importing a module script failed|Loading (CSS )?chunk|error loading dynamically imported module/i.test(error?.message ?? '');
const recentlyReloaded = (): boolean => {
    try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        return Date.now() - last < 30_000;
    } catch {
        return false;
    }
};

export class ErrorBoundary extends Component<Props, State> {
    public state: State = {
        hasError: false,
    };

    public static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error("Uncaught error:", error, errorInfo);
        // A deploy renames the hashed chunks; a React.lazy route that was not loaded yet then
        // fails to import. React swallows that rejection (no unhandledrejection event), so the
        // reload guard in main.tsx never sees it — handle it here: reload once to pick up the
        // new build instead of showing a dead "Something went wrong" screen.
        if (!isStaleChunkError(error)) return;
        if (navigator.onLine === false) {
            // Without a connection a reload would replace the app with the browser's error page: wait for it.
            window.addEventListener('online', () => window.location.reload(), { once: true });
        } else if (!recentlyReloaded()) {
            sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
            window.location.reload();
        }
    }

    public render() {
        if (this.state.hasError) {
            const text = TEXT[document.documentElement.lang.slice(0, 2)] ?? TEXT.es;
            return (
                <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6">
                    <h1 className="text-[27px] font-semibold leading-9 tracking-[-0.015em] text-gray-900">{text.title}</h1>
                    <p className="mt-2 text-[15px] leading-[22px] text-gray-600">{text.body}</p>
                    <Button size="lg" className="mt-6" onClick={() => window.location.reload()}>{text.action}</Button>
                    {import.meta.env.DEV && this.state.error && (
                        <pre className="mt-8 max-h-48 overflow-auto rounded-2xl bg-gray-100 p-4 text-xs text-red-700">{this.state.error.toString()}</pre>
                    )}
                </main>
            );
        }

        return this.props.children;
    }
}
