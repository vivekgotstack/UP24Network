package com.up24network.news;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.DocumentsContract;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient.FileChooserParams;
import android.widget.Toast;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

final class NativeTransfer {
    private static final ExecutorService FILES = Executors.newSingleThreadExecutor();

    private NativeTransfer() {}

    static Intent openDocuments(FileChooserParams params) {
        var types = new LinkedHashSet<String>();
        for (String groups : params.getAcceptTypes()) {
            if (groups == null) continue;
            for (String accept : groups.split(",")) {
                String type = accept.trim().toLowerCase(Locale.ROOT);
                if (type.startsWith(".")) {
                    type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(type.substring(1));
                }
                if (type != null && type.contains("/")) types.add(type);
            }
        }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(types.size() == 1 ? types.iterator().next() : "*/*");
        if (types.size() > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
        if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        return intent;
    }

    static Uri[] selectedDocuments(Context context, Intent result) {
        if (result == null) return null;
        var picked = new ArrayList<Uri>();
        ClipData clip = result.getClipData();
        if (clip == null) {
            if (readable(context, result.getData())) picked.add(result.getData());
        } else {
            for (int index = 0; index < clip.getItemCount(); index++) {
                Uri uri = clip.getItemAt(index).getUri();
                if (readable(context, uri)) picked.add(uri);
            }
        }
        return picked.isEmpty() ? null : picked.toArray(new Uri[0]);
    }

    private static boolean readable(Context context, Uri uri) {
        return uri != null && ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())
                && context.checkUriPermission(uri, Process.myPid(), Process.myUid(),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION) == PackageManager.PERMISSION_GRANTED;
    }

    static Intent createDocument(String url, String contentDisposition, String mimeType) {
        String type = mimeType == null ? "" : mimeType.split(";", 2)[0].trim();
        if (!type.matches("[a-zA-Z0-9.+_-]+/[a-zA-Z0-9.+_-]+")) type = "application/octet-stream";
        String name = URLUtil.guessFileName(url, contentDisposition, type).replaceAll("[\\p{Cntrl}/\\\\]", "_");
        return new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type).putExtra(Intent.EXTRA_TITLE, name);
    }

    static void save(Context context, SiteOrigin origin, String url, Uri document) {
        Context app = context.getApplicationContext();
        Toast.makeText(app, R.string.download_started, Toast.LENGTH_SHORT).show();
        FILES.execute(() -> {
            int result = R.string.download_saved;
            try {
                download(app.getContentResolver(), origin, url, document);
            } catch (IOException | RuntimeException failure) {
                result = R.string.download_failed;
                try { DocumentsContract.deleteDocument(app.getContentResolver(), document); }
                catch (Exception ignored) { /* The document provider may not allow deletion. */ }
            }
            int message = result;
            new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(app, message, Toast.LENGTH_SHORT).show());
        });
    }

    private static void download(ContentResolver resolver, SiteOrigin origin, String requested, Uri document) throws IOException {
        URI target = SiteOrigin.https(requested);
        // Once a download leaves the publication, do not attach cookies on any further hop.
        boolean firstParty = origin.contains(requested);
        for (int hop = 0; target != null && hop <= 5; hop++) {
            var connection = (HttpsURLConnection) target.toURL().openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(30_000);
            firstParty &= origin.contains(target.toString());
            if (firstParty) {
                String cookie = CookieManager.getInstance().getCookie(target.toASCIIString());
                if (cookie != null) connection.setRequestProperty("Cookie", cookie);
            }
            try {
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = connection.getHeaderField("Location");
                    target = location == null ? null : SiteOrigin.https(target.resolve(location).toString());
                    continue;
                }
                if (status < 200 || status >= 300) throw new IOException("Download failed");
                try (InputStream input = connection.getInputStream();
                     OutputStream output = resolver.openOutputStream(document, "wt")) {
                    if (output == null) throw new IOException("Cannot write to the selected document");
                    byte[] buffer = new byte[32 * 1024];
                    for (int count; (count = input.read(buffer)) != -1;) output.write(buffer, 0, count);
                }
                return;
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("Invalid download redirect");
    }
}
