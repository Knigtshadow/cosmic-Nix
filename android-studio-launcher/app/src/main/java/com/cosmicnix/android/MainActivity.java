package com.cosmicnix.android;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;

public class MainActivity extends Activity {
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0B0D14"));
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());
        webView.addJavascriptInterface(new CosmicBridge(), "CosmicBridge");
        setContentView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    public class CosmicBridge {
        @JavascriptInterface
        public String getDeviceInfo() {
            File dir = new File(Environment.getExternalStorageDirectory(), "AI Projects/Cosmic_Nix");
            int count = (dir.exists() && dir.list() != null) ? dir.list().length : 0;
            return "{\"model\":\"" + Build.MODEL + "\",\"sdk\":" + Build.VERSION.SDK_INT + ",\"nixDirExists\":" + dir.exists() + ",\"nixItems\":" + count + "}";
        }
        @JavascriptInterface
        public void loadUrl(final String url) {
            runOnUiThread(() -> webView.loadUrl(url));
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
