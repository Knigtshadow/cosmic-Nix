package com.cosmicnix.android;

import android.app.Activity;
import android.content.Intent;
import android.os.AsyncTask;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.File;
import java.net.Socket;

/**
 * MainActivity:
 *   1. Starts the Cosmic Nix Flask backend (internal or via Termux).
 *   2. Displays the React/Vite frontend in a WebView.
 */
public class MainActivity extends Activity {

    private static final String TAG = "CosmicNix-Main";
    private static final String APP_DIR = "/data/local/tmp/CosmicNix4/android-build";

    private WebView mWebView;
    private TextView mStatus;
    private ProgressBar mProgressBar;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);

        mProgressBar = new ProgressBar(this);
        mProgressBar.setIndeterminate(true);
        layout.addView(mProgressBar);

        mStatus = new TextView(this);
        mStatus.setText("Initializing Cosmic Nix...");
        mStatus.setTextColor(0xFFFFFFFF);
        layout.addView(mStatus);

        setContentView(layout);

        mWebView = new WebView(this);
        WebSettings settings = mWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        mWebView.setWebViewClient(new WebViewClient());
        mWebView.setWebChromeClient(new WebChromeClient());
        layout.addView(mWebView);

        // Start backend server, then load the UI.
        new ServerLauncher().execute();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (mWebView != null) {
            mWebView.stopLoading();
            mWebView.clearHistory();
            mWebView.destroy();
            mWebView = null;
        }
    }

    private class ServerLauncher extends AsyncTask<Void, Void, Boolean> {

        private String mLastError = "unknown error";

        @Override
        protected Boolean doInBackground(Void... params) {
            return startServer();
        }

        @Override
        protected void onPostExecute(Boolean ok) {
            if (ok) {
                mStatus.setText("Server ready. Loading UI...");
                if (mWebView != null) {
                    mWebView.loadUrl("http://127.0.0.1:8080/");
                }
            } else {
                mStatus.setText("Server failed: " + mLastError);
                Log.e(TAG, "ServerLauncher: " + mLastError);
            }
        }

        private Boolean startServer() {
            File dir = new File(APP_DIR);
            if (!dir.exists() || !dir.isDirectory()) {
                mLastError = "App directory missing: " + APP_DIR;
                Log.e(TAG, mLastError);
                return false;
            }

            if (isPortListening(8080)) {
                Log.i(TAG, "Server already running on 8080");
                return true;
            }

            if (tryStartInternal()) {
                if (waitForPort(8080, 20)) return true;
                Log.w(TAG, "run.sh timeout; trying Termux");
            }

            if (tryStartTermux()) {
                if (waitForPort(8080, 30)) return true;
                Log.e(TAG, "Termux server did not start on 8080");
            } else {
                Log.e(TAG, "Termux RunCommandService not reachable");
            }
            return false;
        }

        private boolean isPortListening(int port) {
            try {
                Socket s = new Socket("127.0.0.1", port);
                s.close();
                return true;
            } catch (Exception e) { return false; }
        }

        private boolean waitForPort(int port, int seconds) {
            long deadline = System.currentTimeMillis() + seconds * 1000L;
            while (System.currentTimeMillis() < deadline) {
                if (isPortListening(port)) return true;
                try { Thread.sleep(400); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return false; }
            }
            return false;
        }

        private boolean tryStartInternal() {
            File sh = new File(APP_DIR, "run.sh");
            if (!sh.exists()) {
                mLastError = "run.sh not found at " + sh.getAbsolutePath();
                Log.e(TAG, mLastError);
                return false;
            }
            try {
                sh.setExecutable(true);
                Process p = Runtime.getRuntime().exec(new String[]{ sh.getAbsolutePath() });
                int rc = p.waitFor();
                Log.i(TAG, "run.sh exited: " + rc);
                return rc == 0;
            } catch (Exception e) {
                Log.e(TAG, "tryStartInternal failed", e);
                return false;
            }
        }

        private boolean tryStartTermux() {
            try {
                Intent intent = new Intent("com.termux.RUN_COMMAND");
                intent.setClassName("com.termux", "com.termux.app.RunCommandService");
                intent.putExtra("com.termux.RUN_COMMAND", APP_DIR + "/server.py");
                intent.putExtra("com.termux.RUN_COMMAND_PATH", APP_DIR);
                intent.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", "--port 8080");
                intent.putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "start");
                intent.putExtra("com.termux.RUN_COMMAND_WORKDIR", APP_DIR);
                intent.putExtra("com.termux.RUN_COMMAND_BACKGROUND", false);
                sendBroadcast(intent);
                Log.i(TAG, "Termux RunCommandService broadcast sent");
                return true;
            } catch (Exception e) {
                Log.e(TAG, "tryStartTermux failed", e);
                return false;
            }
        }
    }
}
