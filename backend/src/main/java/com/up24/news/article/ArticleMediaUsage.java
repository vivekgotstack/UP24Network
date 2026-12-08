package com.up24.news.article;

/** Media deletion checks current reports and retained revision snapshots. */
public interface ArticleMediaUsage {
    String SITE_ORIGIN_PATTERN = "https://(www\\.)?(themorningexpres\\.com|up24network\\.com)(:[0-9]+)?";

    boolean inUse(String url);

    static String managedPath(String url) {
        if (url == null) return null;
        var path = url.trim().replaceFirst("^" + SITE_ORIGIN_PATTERN + "(?=/)", "")
                .replaceFirst("[?#].*$", "");
        return path.matches("/media/([a-f0-9]{64}\\.webp|videos/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\\.mp4)")
                ? path : null;
    }
}
