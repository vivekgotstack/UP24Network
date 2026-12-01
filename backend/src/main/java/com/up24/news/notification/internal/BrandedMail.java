package com.up24.news.notification.internal;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
class BrandedMail {
    private static final Pattern SLOT = Pattern.compile("\\[\\[([a-z]+)]]");
    private static final DateTimeFormatter EXPIRY = DateTimeFormatter.ofPattern("d MMM yyyy, h:mm a 'IST'", Locale.ENGLISH)
            .withZone(ZoneId.of("Asia/Kolkata"));
    private final String template;
    private final String site;

    BrandedMail(@Value("${up24.public-site-url:${SITE_URL:}}") String configuredSite) throws IOException {
        template = new ClassPathResource("mail/layout.html").getContentAsString(StandardCharsets.UTF_8);
        site = configuredSite.isBlank() ? "https://themorningexpres.com" : configuredSite.strip().replaceFirst("/+$", "");
    }

    MailMessage code(String recipient, String code, Instant expiresAt, boolean recovery) {
        String title = recovery ? "Reset your password" : "Your newsroom sign-in code";
        String body = paragraph(recovery ? "Enter this code on the password reset page."
                : "Enter this code to finish signing in to the newsroom.")
                + "<div style=\"margin:0 0 18px;padding:14px 18px;background-color:#edf3ff;color:#082669;"
                + "font:700 30px/1.3 Consolas,monospace;letter-spacing:4px;border-radius:6px;\">" + escape(code) + "</div>"
                + paragraph("This code expires at " + EXPIRY.format(expiresAt) + " and can only be used once. Keep it private.")
                + paragraph("If you did not request this code, you can ignore this email.");
        String tag = recovery ? "password-recovery" : "newsroom-login";
        return new MailMessage(recipient, title + " | The Morning Express", render(title, body), tag);
    }

    String review(String details, URI link) {
        String body = paragraph(details) + paragraph("Sign in as an administrator to review the pending contributions.")
                + "<a href=\"" + escape(link.toASCIIString()) + "\" style=\"display:inline-block;background-color:#082669;"
                + "color:#ffffff;padding:11px 18px;border-radius:6px;text-decoration:none;font-weight:bold;\">Open review queue</a>";
        return render("Daily editorial review", body);
    }

    private String render(String title, String body) {
        Map<String, String> slots = Map.of("title", escape(title), "site", escape(site), "body", body, "footer", "");
        return SLOT.matcher(template).replaceAll(match -> Matcher.quoteReplacement(slots.get(match.group(1))));
    }

    private static String paragraph(String text) {
        return "<p style=\"margin:0 0 16px;\">" + escape(text) + "</p>";
    }

    private static String escape(String text) {
        return HtmlUtils.htmlEscape(text, StandardCharsets.UTF_8.name());
    }
}
