package com.up24network.news;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.Parcel;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SafeBrowsingResponse;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;

public final class MainActivity extends ComponentActivity {
    private static final String SHELL = "TheMorningExpressAndroid/1.0";
    private static final String BRIDGE = "Up24Native";
    private static final long LOAD_TIMEOUT_MS = 25_000;
    private static final int FILL = ViewGroup.LayoutParams.MATCH_PARENT;
    private static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
    private static final String WATCH_THEME = """
            (() => {
              if (window !== window.top || !window.Up24Native) return;
              const watch = () => {
                const root = document.documentElement;
                const report = () => {
                  const mode = root.dataset.theme;
                  if (mode === 'light' || mode === 'dark') {
                    window.Up24Native.postMessage(JSON.stringify({type: 'theme', mode}));
                  }
                };
                new MutationObserver(report).observe(root, {attributeFilter: ['data-theme']});
                report();
              };
              if (document.documentElement) watch();
              else document.addEventListener('DOMContentLoaded', watch, {once: true});
            })();
            """;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable loadTimeout = () -> showFailure(R.string.network_error);
    private final Runnable closePopup = this::disposePopup;
    private final HomeClient navigation = new HomeClient();
    private final HomeChrome chrome = new HomeChrome();
    private final OnBackPressedCallback backCallback = new OnBackPressedCallback(false) {
        @Override public void handleOnBackPressed() { handleBack(); }
    };
    private final ActivityResultLauncher<Intent> pickFiles = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> completeFileSelection(result.getResultCode(), result.getData()));
    private final ActivityResultLauncher<Intent> chooseDownload = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> completeDownload(result.getResultCode(), result.getData()));
    private FrameLayout root;
    private FrameLayout content;
    private View overlay;
    private WebView web;
    private WebView popup;
    private SiteOrigin origin;
    private WindowInsetsControllerCompat bars;
    private ValueCallback<Uri[]> fileSelection;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private View fullscreen;
    private String pendingDownload;
    private String requested;
    private String lastVisible;
    private int failure;
    private boolean hasDrawn;
    private boolean documentScript;
    private boolean dark;
    private long lastInteraction = -30_000;
    private long lastNativeAction = -5_000;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getOnBackPressedDispatcher().addCallback(this, backCallback);
        origin = new SiteOrigin(getString(R.string.launch_url));
        dark = getPreferences(MODE_PRIVATE).getBoolean("dark", systemDark());
        WindowCompat.enableEdgeToEdge(getWindow());
        root = new FrameLayout(this);
        content = new FrameLayout(this);
        root.addView(content, new FrameLayout.LayoutParams(FILL, FILL));
        bars = WindowCompat.getInsetsController(getWindow(), root);
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            int types = WindowInsetsCompat.Type.displayCutout();
            if (fullscreen == null) types |= WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime();
            var safe = insets.getInsets(types);
            content.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(root);
        applyColours();

        String initial = incomingLink(getIntent());
        lastVisible = saved == null ? null : verified(saved.getString("visible"));
        requested = saved == null ? null : verified(saved.getString("requested"));
        pendingDownload = saved == null ? null : saved.getString("download");
        if (initial != null && saved == null) requested = initial;
        if (requested == null) requested = lastVisible != null ? lastVisible : origin.home();
        showOverlay(0);

        if (!createWebView()) return;
        if (saved != null && saved.getInt("failure") != 0) {
            showFailure(saved.getInt("failure"));
        } else if (saved != null && saved.getBundle("web") != null
                && web.restoreState(saved.getBundle("web")) != null) {
            armTimeout();
        } else {
            load(requested);
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String link = incomingLink(intent);
        if (link != null && (web == null || failure != 0 || !link.equals(web.getUrl()))) load(link);
    }

    private String incomingLink(Intent intent) {
        return Intent.ACTION_VIEW.equals(intent.getAction()) ? verified(intent.getDataString()) : null;
    }

    private String verified(String url) { return origin.contains(url) ? url : null; }

    @SuppressLint("SetJavaScriptEnabled") // JavaScript runs the first-party Next.js application.
    private boolean createWebView() {
        try {
            web = new WebView(this);
        } catch (RuntimeException unavailable) {
            showFailure(R.string.webview_error);
            return false;
        }
        WebView.setWebContentsDebuggingEnabled(false);
        web.setBackgroundColor(paper());
        web.setWebViewClient(navigation);
        web.setWebChromeClient(chrome);
        web.setDownloadListener((url, ignoredAgent, disposition, mime, length) -> requestDownload(url, disposition, mime));
        WebSettings settings = web.getSettings();
        restrict(settings);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSupportMultipleWindows(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUserAgentString(settings.getUserAgentString() + " " + SHELL);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);
        installBridge();
        if (overlay != null) web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        content.addView(web, 0, new FrameLayout.LayoutParams(FILL, FILL));
        return true;
    }

    private static void restrict(WebSettings settings) {
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setGeolocationEnabled(false);
        if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
    }

    private void installBridge() {
        documentScript = false;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        var allowed = Collections.singleton(origin.rule());
        WebViewCompat.addWebMessageListener(web, BRIDGE, allowed, (view, message, source, mainFrame, reply) -> {
            if (view != web || !mainFrame || !origin.contains(source.toString())
                    || message.getType() != androidx.webkit.WebMessageCompat.TYPE_STRING) return;
            String body = message.getData();
            if (body == null || body.length() > 8192) return;
            try {
                var payload = new JSONObject(body);
                switch (payload.optString("type")) {
                    case "theme" -> applyPageTheme(payload.optString("mode"));
                    case "share" -> shareStory(payload.optString("title"), payload.optString("url"));
                    case "print" -> printStory(payload.optString("title"));
                    default -> { /* No other native actions are exposed. */ }
                }
            } catch (JSONException ignored) { /* Malformed messages have no side effects. */ }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, WATCH_THEME, allowed);
            documentScript = true;
        }
    }

    private void applyPageTheme(String mode) {
        if (!"light".equals(mode) && !"dark".equals(mode)) return;
        boolean next = "dark".equals(mode);
        if (dark == next) return;
        dark = next;
        getPreferences(MODE_PRIVATE).edit().putBoolean("dark", dark).apply();
        applyColours();
        if (overlay != null) showOverlay(failure);
    }

    private boolean allowReaderAction() {
        if (web == null || !hasDrawn || failure != 0 || !hasWindowFocus() || !origin.contains(web.getUrl())
                || SystemClock.elapsedRealtime() - lastInteraction > 2000
                || SystemClock.elapsedRealtime() - lastNativeAction < 1000) return false;
        lastNativeAction = SystemClock.elapsedRealtime();
        return true;
    }

    private void shareStory(String title, String url) {
        if (!origin.contains(url) || !allowReaderAction()) return;
        Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_SUBJECT, title.substring(0, Math.min(title.length(), 240)))
                .putExtra(Intent.EXTRA_TEXT, url);
        launchExternal(Intent.createChooser(share, getString(R.string.share)));
    }

    private void printStory(String title) {
        var manager = getSystemService(PrintManager.class);
        if (manager == null || !allowReaderAction()) return;
        String name = title.trim().isEmpty() ? getString(R.string.app_name) : title.substring(0, Math.min(title.length(), 180));
        WebView printed = web;
        var document = printed.createPrintDocumentAdapter(name);
        manager.print(name, new PrintDocumentAdapter() {
            @Override public void onStart() {
                printed.setVisibility(View.INVISIBLE);
                document.onStart();
            }
            @Override public void onLayout(PrintAttributes old, PrintAttributes next, CancellationSignal cancel,
                                           LayoutResultCallback result, Bundle extras) {
                document.onLayout(old, next, cancel, result, extras);
            }
            @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                                          CancellationSignal cancel, WriteResultCallback result) {
                document.onWrite(pages, destination, cancel, result);
            }
            @Override public void onFinish() {
                document.onFinish();
                if (printed == web && fullscreen == null) printed.setVisibility(View.VISIBLE);
            }
        }, null);
    }

    @Override public void onUserInteraction() {
        super.onUserInteraction();
        lastInteraction = SystemClock.elapsedRealtime();
    }

    private void load(String url) {
        String target = verified(url);
        if (target == null) return;
        requested = target;
        failure = 0;
        if (overlay != null || web == null || !hasDrawn) showOverlay(0);
        if (web == null && !createWebView()) return;
        web.loadUrl(target);
        armTimeout();
    }

    private void armTimeout() {
        main.removeCallbacks(loadTimeout);
        main.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
    }

    private void pageVisible(WebView view, String url) {
        if (view != web || failure != 0 || !origin.contains(url)) return;
        lastVisible = url;
        requested = url;
        hasDrawn = true;
        main.removeCallbacks(loadTimeout);
        if (overlay != null) {
            content.removeView(overlay);
            overlay = null;
        }
        view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        updateBack();
    }

    private void showFailure(int reason) {
        main.removeCallbacks(loadTimeout);
        failure = reason;
        leaveFullscreen();
        if (web != null) web.stopLoading();
        showOverlay(reason);
        updateBack();
    }

    private void showOverlay(int reason) {
        if (overlay != null) content.removeView(overlay);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setClickable(true);
        scroll.setBackgroundColor(paper());
        LinearLayout stack = new LinearLayout(this);
        stack.setOrientation(LinearLayout.VERTICAL);
        stack.setGravity(Gravity.CENTER);
        stack.setPadding(dp(24), dp(18), dp(24), dp(20));
        scroll.addView(stack, new ScrollView.LayoutParams(FILL, WRAP));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        logo.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        stack.addView(logo, new LinearLayout.LayoutParams(dp(108), dp(108)));
        TextView name = text(R.string.app_name, 24);
        name.setTypeface(Typeface.create("serif", Typeface.BOLD));
        ViewCompat.setAccessibilityHeading(name, true);
        stack.addView(name, new LinearLayout.LayoutParams(WRAP, WRAP));
        TextView message = text(reason == 0 ? R.string.opening : reason, 16);
        message.setMaxWidth(dp(480));
        addWithMargin(stack, message, 8, WRAP, WRAP);
        if (reason == 0) {
            ProgressBar progress = new ProgressBar(this);
            progress.setIndeterminateTintList(ColorStateList.valueOf(accent()));
            progress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            addWithMargin(stack, progress, 18, dp(24), dp(24));
        } else {
            addWithMargin(stack, button(R.string.retry, () -> load(requested)), 18, WRAP, WRAP);
            if (!origin.home().equals(requested)) {
                addWithMargin(stack, button(R.string.home, () -> load(origin.home())), 6, WRAP, WRAP);
            }
            message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            scroll.setFocusableInTouchMode(true);
        }
        overlay = scroll;
        content.addView(overlay, new FrameLayout.LayoutParams(FILL, FILL));
        if (reason != 0) overlay.requestFocus();
        if (web != null) web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
    }

    private TextView text(int text, int size) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setGravity(Gravity.CENTER);
        view.setTextColor(getColor(dark ? R.color.ink_dark : R.color.ink_light));
        return view;
    }

    private Button button(int label, Runnable action) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setMinHeight(dp(48));
        button.setPadding(dp(24), dp(10), dp(24), dp(10));
        button.setTextColor(dark ? getColor(R.color.paper_dark) : Color.WHITE);
        var background = new GradientDrawable();
        background.setCornerRadius(dp(8));
        background.setColor(accent());
        button.setBackgroundTintList(null);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(dark ? 0x33111923 : 0x40FFFFFF), background, null));
        button.setOnClickListener(view -> action.run());
        return button;
    }

    private void addWithMargin(LinearLayout stack, View view, int top, int width, int height) {
        var params = new LinearLayout.LayoutParams(width, height);
        params.topMargin = dp(top);
        stack.addView(view, params);
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private int paper() { return getColor(dark ? R.color.paper_dark : R.color.paper_light); }
    private int accent() { return getColor(dark ? R.color.accent_dark : R.color.accent_light); }
    private boolean systemDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyColours() {
        boolean video = fullscreen != null;
        root.setBackgroundColor(video ? Color.BLACK : paper());
        if (web != null) web.setBackgroundColor(paper());
        bars.setAppearanceLightStatusBars(!dark && !video);
        bars.setAppearanceLightNavigationBars(!dark && !video);
        if (Build.VERSION.SDK_INT < 26) getWindow().setNavigationBarColor(getColor(R.color.paper_dark));
    }

    private void openExternal(Uri url) {
        String scheme = url.getScheme();
        if (scheme == null) return;
        Intent action;
        switch (scheme.toLowerCase(Locale.ROOT)) {
            case "https" -> {
                if (SiteOrigin.https(url.toString()) == null) return;
                action = new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE);
            }
            case "mailto", "sms", "smsto" -> action = new Intent(Intent.ACTION_SENDTO, url);
            case "tel" -> action = new Intent(Intent.ACTION_DIAL, url);
            default -> { return; }
        }
        launchExternal(action);
    }

    private void launchExternal(Intent intent) {
        try { startActivity(intent); }
        catch (ActivityNotFoundException | SecurityException unavailable) { toast(R.string.no_app); }
    }

    private void toast(int message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }

    private void requestDownload(String url, String disposition, String mime) {
        if (web == null || !origin.contains(web.getUrl()) || SiteOrigin.https(url) == null) {
            toast(R.string.download_unsupported);
            return;
        }
        if (pendingDownload != null) return;
        try {
            pendingDownload = url;
            chooseDownload.launch(NativeTransfer.createDocument(url, disposition, mime));
        } catch (ActivityNotFoundException unavailable) {
            pendingDownload = null;
            toast(R.string.no_picker);
        }
    }

    private void completeFileSelection(int result, Intent data) {
        ValueCallback<Uri[]> callback = fileSelection;
        fileSelection = null;
        if (callback != null) callback.onReceiveValue(result == RESULT_OK ? NativeTransfer.selectedDocuments(this, data) : null);
    }

    private void completeDownload(int result, Intent data) {
        String url = pendingDownload;
        pendingDownload = null;
        Uri destination = data == null ? null : data.getData();
        if (result == RESULT_OK && SiteOrigin.https(url) != null && destination != null
                && "content".equals(destination.getScheme()) && (data.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0) {
            NativeTransfer.save(this, origin, url, destination);
        }
    }

    private void cancelSelection() {
        if (fileSelection != null) {
            fileSelection.onReceiveValue(null);
            fileSelection = null;
        }
    }

    private void acceptPopup(WebView child, String url) {
        if (child != popup || "about:blank".equals(url)) return;
        child.stopLoading();
        main.post(() -> {
            if (child != popup) return;
            disposePopup();
            if (origin.contains(url)) load(url);
            else openExternal(Uri.parse(url));
        });
    }

    private void disposePopup() {
        main.removeCallbacks(closePopup);
        if (popup == null) return;
        WebView previous = popup;
        popup = null;
        previous.stopLoading();
        previous.destroy();
    }

    private void leaveFullscreen() {
        if (fullscreen == null) return;
        View previous = fullscreen;
        fullscreen = null;
        var callback = fullscreenCallback;
        fullscreenCallback = null;
        content.removeView(previous);
        if (web != null) web.setVisibility(View.VISIBLE);
        bars.show(WindowInsetsCompat.Type.systemBars());
        ViewCompat.requestApplyInsets(root);
        applyColours();
        updateBack();
        if (callback != null) callback.onCustomViewHidden();
    }

    private boolean canHandleBack() {
        return fullscreen != null || (web != null && web.canGoBack())
                || (failure != 0 && !origin.home().equals(requested));
    }

    private void updateBack() {
        backCallback.setEnabled(canHandleBack());
    }

    private void handleBack() {
        if (fullscreen != null) {
            leaveFullscreen();
        } else if (web != null && web.canGoBack()) {
            if (failure != 0) showOverlay(0);
            failure = 0;
            web.goBack();
        } else if (failure != 0 && !origin.home().equals(requested)) {
            load(origin.home());
        }
        updateBack();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("requested", requested);
        out.putString("visible", lastVisible);
        out.putString("download", pendingDownload);
        out.putInt("failure", failure);
        if (web == null || failure != 0) return;
        Bundle history = new Bundle();
        if (web.saveState(history) == null) return;
        Parcel serialized = Parcel.obtain();
        try {
            serialized.writeBundle(history);
            if (serialized.dataSize() < 320_000) out.putBundle("web", history);
        } finally { serialized.recycle(); }
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (root != null) ViewCompat.requestApplyInsets(root);
    }

    @Override protected void onPause() {
        if (web != null) {
            web.onPause();
            CookieManager cookies = CookieManager.getInstance();
            CompletableFuture.runAsync(cookies::flush);
        }
        super.onPause();
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        ViewCompat.requestApplyInsets(root);
    }

    private void disposeWebView() {
        if (web == null) return;
        WebView previous = web;
        web = null;
        content.removeView(previous);
        previous.destroy();
    }

    @Override protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        leaveFullscreen();
        cancelSelection();
        disposePopup();
        disposeWebView();
        super.onDestroy();
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Navigation blocked",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private final class HomeClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame()) {
                return !"https".equalsIgnoreCase(url.getScheme())
                        && !"about:blank".equals(url.toString()) && !"about:srcdoc".equals(url.toString());
            }
            if (origin.contains(url.toString())) return false;
            if (request.hasGesture() || (request.isRedirect() && SystemClock.elapsedRealtime() - lastInteraction < 6000)) {
                openExternal(url);
                main.removeCallbacks(loadTimeout);
                if (lastVisible != null) pageVisible(view, lastVisible);
            }
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            // WebView omits shouldOverrideUrlLoading for POST requests.
            return request.isForMainFrame() && !origin.contains(request.getUrl().toString()) ? blocked() : null;
        }

        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (view != web) return;
            if (!origin.contains(url)) {
                view.stopLoading();
                showFailure(R.string.secure_error);
                return;
            }
            if (failure != 0) return;
            requested = url;
            armTimeout();
        }

        @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            if (view == web && hasDrawn && failure == 0 && origin.contains(url)) requested = url;
            updateBack();
        }

        @Override public void onPageCommitVisible(WebView view, String url) {
            pageVisible(view, url);
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (view != web || failure != 0 || !origin.contains(url)) return;
            if (!documentScript && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                view.evaluateJavascript(WATCH_THEME, null);
            }
            view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                @Override public void onComplete(long id) {
                    if (!url.equals(view.getUrl())) return;
                    pageVisible(view, url);
                }
            });
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (view == web && request.isForMainFrame() && failure == 0) {
                int reason = error.getErrorCode() == ERROR_FAILED_SSL_HANDSHAKE ? R.string.secure_error : R.string.network_error;
                showFailure(reason);
            }
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            int status = response.getStatusCode();
            if (view == web && request.isForMainFrame() && (status >= 500 || status == 429 || status == 408)) {
                showFailure(R.string.server_error);
            }
        }

        @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            handler.cancel();
            if (view == web && requested != null && requested.equals(error.getUrl())) showFailure(R.string.secure_error);
        }

        @Override public void onSafeBrowsingHit(WebView view, WebResourceRequest request, int threat, SafeBrowsingResponse response) {
            if (Build.VERSION.SDK_INT >= 27) response.backToSafety(false);
            if (view == web && request.isForMainFrame()) showFailure(R.string.secure_error);
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail details) {
            if (view != web) return false;
            disposeWebView();
            cancelSelection();
            showFailure(R.string.renderer_error);
            return true;
        }
    }

    private final class HomeChrome extends WebChromeClient {
        @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean userGesture, Message result) {
            if (view != web || !userGesture || !origin.contains(view.getUrl()) || popup != null) return false;
            popup = new WebView(MainActivity.this);
            restrict(popup.getSettings());
            popup.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView child, WebResourceRequest request) {
                    if (request.isForMainFrame()) acceptPopup(child, request.getUrl().toString());
                    return true;
                }
                @Override public void onPageStarted(WebView child, String url, android.graphics.Bitmap favicon) {
                    acceptPopup(child, url);
                }
                @Override public WebResourceResponse shouldInterceptRequest(WebView child, WebResourceRequest request) {
                    return blocked();
                }
                @Override public boolean onRenderProcessGone(WebView child, RenderProcessGoneDetail detail) {
                    if (child == popup) disposePopup();
                    return true;
                }
            });
            ((WebView.WebViewTransport) result.obj).setWebView(popup);
            result.sendToTarget();
            main.postDelayed(closePopup, 8000);
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (view != web || !origin.contains(view.getUrl()) || fileSelection != null) return false;
            fileSelection = callback;
            try { pickFiles.launch(NativeTransfer.openDocuments(params)); }
            catch (ActivityNotFoundException unavailable) {
                cancelSelection();
                toast(R.string.no_picker);
            }
            return true;
        }

        @Override public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreen != null || overlay != null) {
                callback.onCustomViewHidden();
                return;
            }
            fullscreen = view;
            fullscreenCallback = callback;
            if (web != null) web.setVisibility(View.INVISIBLE);
            view.setBackgroundColor(Color.BLACK);
            content.addView(view, new FrameLayout.LayoutParams(FILL, FILL));
            bars.hide(WindowInsetsCompat.Type.systemBars());
            ViewCompat.requestApplyInsets(root);
            applyColours();
            updateBack();
        }

        @Override public void onHideCustomView() { leaveFullscreen(); }
    }
}
