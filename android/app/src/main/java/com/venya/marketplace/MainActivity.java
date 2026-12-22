package com.venya.marketplace;

import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

/**
 * The app is descu.ai in its own window (capacitor.config.ts). What only a phone can do (voice,
 * camera, signing in with Google) comes from the plugins.
 */
public class MainActivity extends BridgeActivity {

    /** On a slow connection the start picture gives way to the page after this long, drawn or not. */
    private static final long START_PICTURE_MS = 8000;
    private static final long LOOK_AGAIN_MS = 100;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean drawn = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this).setKeepOnScreenCondition(() -> !drawn);
        registerPlugin(SpeechPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null) { // No WebView on this phone: Capacitor shows its own message.
            drawn = true;
            return;
        }
        handler.postDelayed(() -> drawn = true, START_PICTURE_MS);
        lookForFirstScreen();
        leaveFromOfflinePage();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    /** The page is blank until its script has run. The start picture stays until there is something to see. */
    private void lookForFirstScreen() {
        if (drawn) return;
        bridge
            .getWebView()
            .evaluateJavascript("!!document.querySelector('#root > *')", (found) -> {
                if ("true".equals(found)) drawn = true;
                else handler.postDelayed(this::lookForFirstScreen, LOOK_AGAIN_MS);
            });
    }

    /** On descu.ai the page answers the back button (src/app/useBackButton.ts); the offline page cannot. */
    private void leaveFromOfflinePage() {
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    String url = bridge.getWebView().getUrl();
                    if (url != null && bridge.getHost().equals(Uri.parse(url).getHost())) {
                        moveTaskToBack(true);
                        return;
                    }
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        );
    }
}
