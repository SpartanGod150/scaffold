package com.scaffold.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;

/** Hosts the shared UI (assets/ui) in a WebView. Modes: main, remind (pop-up), block (lock screen). */
public class MainActivity extends Activity {
    static WeakReference<MainActivity> current = new WeakReference<>(null);
    WebView web;
    String mode = "main", task = "";

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Notif.channels(this);
        getWindow().setStatusBarColor(Color.parseColor("#0f1117"));
        getWindow().setNavigationBarColor(Color.parseColor("#0f1117"));
        readIntent(getIntent());
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0f1117"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        if ("1".equals(Store.get(this, "devtools", ""))) WebView.setWebContentsDebuggingEnabled(true);   // set over adb only (DevReceiver)
        web.addJavascriptInterface(new Bridge(this), "AndroidBridge");
        setContentView(web);
        web.loadUrl("file:///android_asset/ui/index.html");
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        CoreService.start(this);
        if (getIntent().getBooleanExtra("selftest", false)) selfTest();
    }


    volatile long notifAt;   // opened from a notification: Quick Access stays out of the way
    private void readIntent(Intent i) {
        if (i.getBooleanExtra("notif", false) && (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) notifAt = System.currentTimeMillis();
        String m = i.getStringExtra("mode");
        mode = m == null ? "main" : m;
        String t = i.getStringExtra("task");
        task = t == null ? "" : t;
        android.net.Uri d = i.getData();   // a join link: scaffold://join?c=K7MQ2P (letters and numbers only)
        if (d != null && "scaffold".equals(d.getScheme()) && "join".equals(d.getHost())) {
            String c = d.getQueryParameter("c");
            mode = "join"; task = c == null ? "" : c.replaceAll("[^0-9A-Za-z]", "");
            setIntent(new Intent(this, MainActivity.class));   // not again on a restart
        }
        boolean overLock = "block".equals(mode) || "remind".equals(mode) || "evremind".equals(mode) || "note".equals(mode);
        if (overLock) { setShowWhenLocked(true); setTurnScreenOn(true); getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
    }

    // One screen: a new pop-up covers the one there, which comes back when the new one closes (two events can start together).
    private final java.util.ArrayDeque<String> waiting = new java.util.ArrayDeque<>();
    private static boolean isPop(String m) { return "remind".equals(m) || "evremind".equals(m); }
    void closePop() {
        if (!isPop(mode) || waiting.isEmpty()) { finish(); return; }
        String[] p = waiting.pop().split("\n", 2); mode = p[0]; task = p[1];   // it closes itself if it was answered meanwhile
        if (web != null) web.evaluateJavascript("window.setMode && window.setMode('" + mode + "','" + task.replace("'", "") + "')", null);
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        String m0 = mode, t0 = task;
        readIntent(i);
        if (!isPop(mode)) waiting.clear();   // Scaffold itself was opened
        else { String now = mode + "\n" + task; waiting.remove(now); if (isPop(m0) && !now.equals(m0 + "\n" + t0)) waiting.push(m0 + "\n" + t0); }
        if (web != null) web.evaluateJavascript("window.setMode && window.setMode('" + mode + "','" + task.replace("'", "") + "')", null);
    }

    static volatile boolean resumed;
    @Override protected void onResume() { super.onResume(); resumed = true; current = new WeakReference<>(this); Sync.pullSoon = true; notifyState(); }   // opening Scaffold reads Google right away
    @Override protected void onPause() { super.onPause(); resumed = false; }

    @Override public void onBackPressed() {
        if (Store.now(this).lock != null) return; // stay on the lock screen
        if (!Store.now(this).notes.isEmpty()) return; // stay on the note until it is dismissed
        if (isPop(mode)) { closePop(); return; }
        super.onBackPressed();
    }

    static void notifyState() {
        MainActivity a = current.get();
        if (a == null || a.web == null) return;
        a.runOnUiThread(() -> { if (a.web != null) a.web.evaluateJavascript("window.onNative && window.onNative()", null); });
    }

    private void selfTest() {
        try (InputStream in = getAssets().open("fixture-out.json")) {
            byte[] buf = new byte[in.available()];
            int n = in.read(buf);
            String bad = Engine.selfTest(new String(buf, 0, n, StandardCharsets.UTF_8));
            Log.i("ScaffoldSelfTest", bad.isEmpty() ? "ENGINE_OK" : "ENGINE_MISMATCH\n" + bad);
            android.widget.FrameLayout host = new android.widget.FrameLayout(this);
            TaskWidget.build(this).apply(this, host);
            Log.i("ScaffoldSelfTest", "WIDGET_OK");
        } catch (Exception e) { Log.i("ScaffoldSelfTest", "ENGINE_ERROR " + e); }
    }
}
