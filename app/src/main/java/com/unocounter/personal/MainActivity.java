package com.unocounter.personal;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final int SPEECH_REQUEST = 100;
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private boolean recognizing;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        web.setBackgroundColor(0xff101523);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (allowed(u)) {
                    WebResourceResponse asset = loader.shouldInterceptRequest(u);
                    if (asset != null) return asset;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !allowed(request.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "UnoNative");
        web.loadUrl("https://" + HOST + "/assets/index.html");
    }

    private boolean allowed(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) &&
            (uri.getPort() == -1 || uri.getPort() == 443) && uri.getPath() != null &&
            uri.getPath().startsWith("/assets/");
    }

    private final class Bridge {
        @JavascriptInterface public void recognizeSpeech(int requestId) {
            runOnUiThread(() -> {
                if (recognizing) { speechResult(requestId, "", "Распознавание уже запущено."); return; }
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ru-RU");
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Назовите очки");
                voiceId = requestId;
                try { recognizing = true; startActivityForResult(intent, SPEECH_REQUEST); }
                catch (Exception e) { recognizing = false; speechResult(requestId, "", "Диктовка недоступна. Используйте микрофон клавиатуры."); }
            });
        }
        @JavascriptInterface public void copyBackup(String text) {
            if (text == null || text.length() > 4_000_000) return;
            runOnUiThread(() -> {
                ClipboardManager clipboard = (ClipboardManager)getSystemService(Context.CLIPBOARD_SERVICE);
                clipboard.setPrimaryClip(ClipData.newPlainText("UNO резервная копия", text));
            });
        }
    }

    private int voiceId;
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SPEECH_REQUEST) return;
        recognizing = false;
        ArrayList<String> words = data == null ? null : data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if (result == RESULT_OK && words != null && !words.isEmpty()) speechResult(voiceId, words.get(0), "");
        else speechResult(voiceId, "", "Запись завершена или отменена.");
    }
    private void speechResult(int id, String text, String message) {
        if (web == null) return;
        web.evaluateJavascript("window.onNativeSpeech?.(" + id + "," + JSONObject.quote(text) + "," + JSONObject.quote(message) + ")", null);
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.close();return true}return false})()", value -> {
            if (!"true".equals(value)) super.onBackPressed();
        });
    }
    @Override protected void onDestroy() {
        if (web != null) { web.removeJavascriptInterface("UnoNative"); web.destroy(); web=null; }
        super.onDestroy();
    }
}
