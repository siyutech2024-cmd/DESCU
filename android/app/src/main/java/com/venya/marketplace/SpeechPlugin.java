package com.venya.marketplace;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * The phone's own speech recognition for the page (src/lib/nativeSpeech.ts): an app's WebView has none.
 * The page gets words, never sound.
 */
@CapacitorPlugin(name = "Speech", permissions = @Permission(alias = SpeechPlugin.MICROPHONE, strings = { Manifest.permission.RECORD_AUDIO }))
public class SpeechPlugin extends Plugin {

    static final String MICROPHONE = "microphone";

    /** Listening right now, or null. Only touched on the main thread. */
    private Listening listening;

    @PluginMethod
    public void available(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(answer);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.reject("This phone has no speech recognition", "unavailable");
        } else if (getPermissionState(MICROPHONE) != PermissionState.GRANTED) {
            requestPermissionForAlias(MICROPHONE, call, "microphoneAnswered");
        } else {
            listen(call);
        }
    }

    @PermissionCallback
    private void microphoneAnswered(PluginCall call) {
        if (getPermissionState(MICROPHONE) == PermissionState.GRANTED) listen(call);
        else call.reject("The microphone was not allowed", "not-allowed");
    }

    /** What was said so far still arrives, followed by "ended". */
    @PluginMethod
    public void stop(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (listening != null) listening.recognizer.stopListening();
            call.resolve();
        });
    }

    /** Forget it: nothing else arrives. */
    @PluginMethod
    public void cancel(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            close();
            call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (listening != null) listening.end(null);
    }

    @Override
    protected void handleOnDestroy() {
        close();
        super.handleOnDestroy();
    }

    private void listen(PluginCall call) {
        String language = call.getString("language", "es-MX");
        int alternatives = call.getInt("alternatives", 1);
        getBridge().executeOnMainThread(() -> {
            close();
            Intent request = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, alternatives);
            listening = new Listening(SpeechRecognizer.createSpeechRecognizer(getContext()));
            listening.recognizer.setRecognitionListener(listening);
            listening.recognizer.startListening(request);
            call.resolve();
        });
    }

    private void close() {
        if (listening == null) return;
        SpeechRecognizer recognizer = listening.recognizer;
        listening = null;
        recognizer.cancel();
        recognizer.destroy();
    }

    /** The names the browser uses for the same problems, so the page explains them the same way. */
    private static String problem(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "no-speech";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "not-allowed";
            case SpeechRecognizer.ERROR_AUDIO:
                return "audio-capture";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "network";
            default:
                return "failed";
        }
    }

    /** One time of listening. Whatever a recognizer still says after it was closed is ignored. */
    private class Listening implements RecognitionListener {

        final SpeechRecognizer recognizer;

        Listening(SpeechRecognizer recognizer) {
            this.recognizer = recognizer;
        }

        private void heard(Bundle results, boolean last) {
            if (listening != this || results == null) return;
            ArrayList<String> texts = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            JSArray alternatives = new JSArray();
            if (texts != null) {
                for (String text : texts) {
                    if (text != null && !text.trim().isEmpty()) alternatives.put(text);
                }
            }
            // Some phones send an empty last result: the page keeps what it heard before.
            if (alternatives.length() == 0) return;
            JSObject event = new JSObject();
            event.put("final", last);
            event.put("alternatives", alternatives);
            notifyListeners("heard", event);
        }

        private void end(String error) {
            if (listening != this) return;
            close();
            JSObject event = new JSObject();
            if (error != null) event.put("error", error);
            notifyListeners("ended", event);
        }

        @Override
        public void onPartialResults(Bundle results) {
            heard(results, false);
        }

        @Override
        public void onResults(Bundle results) {
            heard(results, true);
            end(null);
        }

        @Override
        public void onError(int error) {
            end(problem(error));
        }

        @Override
        public void onReadyForSpeech(Bundle params) {}

        @Override
        public void onBeginningOfSpeech() {}

        @Override
        public void onRmsChanged(float rms) {}

        @Override
        public void onBufferReceived(byte[] buffer) {}

        @Override
        public void onEndOfSpeech() {}

        @Override
        public void onEvent(int type, Bundle params) {}
    }
}
