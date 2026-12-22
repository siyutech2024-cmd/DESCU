import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Recognition } from './recognition';

/** The phone's own speech recognition (android/app/src/main/java/com/venya/marketplace/SpeechPlugin.java). */
interface SpeechPlugin {
    available(): Promise<{ available: boolean }>;
    /** Asks for the microphone the first time. Rejects with code "not-allowed" or "unavailable". */
    start(options: { language: string; alternatives: number }): Promise<void>;
    /** Stops listening and hands over what was said. */
    stop(): Promise<void>;
    cancel(): Promise<void>;
    addListener(event: 'heard', listener: (e: { final: boolean; alternatives: string[] }) => void): Promise<PluginListenerHandle>;
    addListener(event: 'ended', listener: (e: { error?: string }) => void): Promise<PluginListenerHandle>;
}
const Speech = registerPlugin<SpeechPlugin>('Speech');

let phoneListens: boolean | undefined;
/** Inside the app on a phone that can listen. Older versions of the app have no such plugin. */
export const hasNativeSpeech = (): boolean => {
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('Speech')) return false;
    if (phoneListens === undefined) {
        phoneListens = true;
        Speech.available().then(r => { phoneListens = r.available; }, () => { phoneListens = false; });
    }
    return phoneListens;
};

/** Speaks the browser's SpeechRecognition language, because the app's WebView does not have one. */
export class NativeRecognition implements Recognition {
    lang = 'es-MX';
    interimResults = true;
    continuous = false;
    maxAlternatives = 1;
    onresult: Recognition['onresult'] = null;
    onerror: Recognition['onerror'] = null;
    onend: Recognition['onend'] = null;
    private handles: Promise<PluginListenerHandle>[] = [];
    private over = false;

    start(): void {
        this.handles = [
            Speech.addListener('heard', ({ final, alternatives }) => {
                if (this.over || !alternatives.length) return;
                this.onresult?.({ results: [Object.assign(alternatives.map(transcript => ({ transcript })), { isFinal: final })] });
            }),
            Speech.addListener('ended', ({ error }) => this.end(error)),
        ];
        Promise.all(this.handles)
            .then(() => (this.over ? undefined : Speech.start({ language: this.lang, alternatives: this.maxAlternatives })))
            .catch((e: { code?: string }) => this.end(e?.code ?? 'failed'));
    }

    stop(): void {
        Speech.stop().catch(() => this.end());
    }

    abort(): void {
        if (this.over) return;
        this.end('aborted');
        Speech.cancel().catch(() => undefined);
    }

    private end(error?: string): void {
        if (this.over) return;
        this.over = true;
        this.handles.forEach(h => void h.then(handle => handle.remove()));
        if (error) this.onerror?.({ error });
        this.onend?.();
    }
}
