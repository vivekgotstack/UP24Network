package com.up24network.news;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/** The only origin that may own the app's top-level web document. */
final class SiteOrigin {
    private final URI home;
    private final String host;

    SiteOrigin(String launchUrl) {
        home = https(launchUrl);
        if (home == null || !"/".equals(home.getRawPath()) || home.getRawQuery() != null
                || home.getRawFragment() != null) {
            throw new IllegalArgumentException("Invalid application origin");
        }
        host = home.getHost().toLowerCase(Locale.ROOT);
    }

    String home() { return home.toASCIIString(); }
    String rule() { return "https://" + host; }

    boolean contains(String url) {
        URI target = https(url);
        return target != null && host.equalsIgnoreCase(target.getHost());
    }

    static URI https(String url) {
        if (url == null) return null;
        try {
            URI uri = new URI(url);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                    || uri.getRawUserInfo() != null || (uri.getPort() != -1 && uri.getPort() != 443)) {
                return null;
            }
            String expectedAuthority = uri.getHost() + (uri.getPort() == 443 ? ":443" : "");
            return expectedAuthority.equalsIgnoreCase(uri.getRawAuthority()) ? uri : null;
        } catch (URISyntaxException invalid) {
            return null;
        }
    }
}
