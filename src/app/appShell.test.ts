import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from '../../capacitor.config';

const read = (path: string) => readFileSync(join(__dirname, '../..', path), 'utf8');

// Versions 1.4 to 1.6 of the app were built without any server address and opened empty.
test('the phone app opens the live site', () => {
    expect(config.server?.url).toBe('https://descu.ai');
});

test('without internet it shows its own page, which needs nothing from the network', () => {
    expect(config.server?.errorPath).toBe('index.html');
    const page = read(`${config.webDir}/index.html`);
    expect(page).toContain(`var SITE = '${config.server?.url}'`);
    expect(page).not.toMatch(/<link|<img|src=|@import|url\(/);
});

test('the phone lets the page listen and take photos', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    for (const name of ['android.permission.RECORD_AUDIO', 'android.permission.CAMERA', 'android.speech.RecognitionService', 'android.media.action.IMAGE_CAPTURE']) {
        expect(manifest).toContain(name);
    }
    expect(read('android/app/src/main/java/com/venya/marketplace/MainActivity.java')).toContain('registerPlugin(SpeechPlugin.class)');
});
