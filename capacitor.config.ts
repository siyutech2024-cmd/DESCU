import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The phone app opens the live site, so it always shows the same as descu.ai and never needs its own
 * server addresses or keys: a build without them is how versions 1.4–1.6 shipped with nothing in them.
 * Only app-shell/index.html travels inside the app, for when descu.ai cannot be reached.
 */
const config: CapacitorConfig = {
  appId: 'com.venya.marketplace',
  appName: 'DESCU',
  webDir: 'app-shell',
  server: {
    url: 'https://descu.ai',
    errorPath: 'index.html',
    androidScheme: 'https',
  },
  plugins: {
    // The page is white in every mode, so the clock and the battery stay dark.
    SystemBars: { style: 'LIGHT', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
