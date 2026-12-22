package com.venya.marketplace;

import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.widget.ImageView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/**
 * The app is descu.ai in its own window (capacitor.config.ts). What only a phone can do (voice,
 * camera, signing in with Google) comes from the plugins.
 */
public class MainActivity extends BridgeActivity {

    /** However slow the connection, the start picture gives way to the page after this long. */
    private static final long START_PICTURE_MS = 15000;
    private static final long LOOK_AGAIN_MS = 100;
    private static final long REOPEN_AGAIN_MS = 30000;

    private static long reopened = -REOPEN_AGAIN_MS;

    private final Handler handler = new Handler(Looper.getMainLooper());

    /**
     * The icon over the page until there is something to see; null afterwards. The phone's own start
     * screen shows the same icon in the same place, but the app must not hold that one back: until it
     * goes, the phone counts the app as not started and complains when somebody presses back.
     */
    private ImageView startPicture;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(SpeechPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null) return; // No WebView on this phone: Capacitor shows its own message.
        showStartPicture();
        handler.postDelayed(this::showPage, START_PICTURE_MS);
        lookForFirstScreen();
        answerBackButton();
        reopenWhenThePageIsLost();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private void showStartPicture() {
        startPicture = new ImageView(this);
        startPicture.setBackgroundColor(Color.WHITE);
        startPicture.setImageResource(R.drawable.start_picture);
        startPicture.setScaleType(ImageView.ScaleType.CENTER);
        startPicture.setContentDescription(getString(R.string.app_name));
        startPicture.setClickable(true); // Nothing below it can be pressed by accident.
        addContentView(startPicture, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    /** The page is blank until its script has run. */
    private void lookForFirstScreen() {
        if (startPicture == null) return;
        bridge
            .getWebView()
            .evaluateJavascript("!!document.querySelector('#root > *')", (found) -> {
                if ("true".equals(found)) showPage();
                else handler.postDelayed(this::lookForFirstScreen, LOOK_AGAIN_MS);
            });
    }

    private void showPage() {
        if (startPicture == null) return;
        ImageView picture = startPicture;
        startPicture = null;
        picture
            .animate()
            .alpha(0f)
            .setDuration(150)
            .withEndAction(() -> {
                if (picture.getParent() instanceof ViewGroup) ((ViewGroup) picture.getParent()).removeView(picture);
            });
    }

    /** A phone short of memory can take the page away while DESCU is in the background. That would close the app. */
    private void reopenWhenThePageIsLost() {
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    long now = SystemClock.elapsedRealtime();
                    if (now - reopened < REOPEN_AGAIN_MS) return false; // It keeps happening: do not blink forever.
                    reopened = now;
                    recreate();
                    return true;
                }
            }
        );
    }

    /** On descu.ai the page answers the back button (src/app/useBackButton.ts). Before that, and without internet, it leaves. */
    private void answerBackButton() {
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    String url = bridge.getWebView().getUrl();
                    boolean offline = url != null && bridge.getHost().equals(Uri.parse(url).getHost());
                    if (startPicture != null || offline) {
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
