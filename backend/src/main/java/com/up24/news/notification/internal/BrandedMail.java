package com.up24.news.notification.internal;

import com.up24.news.branding.PublicationBrand;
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
        String title = recovery ? "Reset your password" : "Finish signing in to the newsroom";
        String preview = recovery ? "Use this one-time code to reset your password."
                : "Use this one-time code to finish signing in to the newsroom.";
        String introduction = recovery ? "Enter the code below on the password reset page."
                : "Enter the code below on the newsroom sign-in page.";
        String body = paragraph(introduction) + """
                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                  <tr><td align="center" bgcolor="#082450" style="padding:17px 12px 16px;border-radius:6px;color:#ffffff;">
                    <div style="color:#dbe8fb;font:700 12px/1.4 Arial,sans-serif;letter-spacing:1px;">ONE-TIME CODE</div>
                    <div dir="ltr" style="margin-top:5px;color:#ffffff;font:700 34px/1.2 Consolas,'Courier New',monospace;letter-spacing:5px;">%s</div>
                  </td></tr>
                </table>
                <p style="margin:12px 0 20px;color:#4c5c73;font-size:14px;">Expires %s.</p>
                <p style="margin:0;padding-top:15px;border-top:1px solid #d8e1ed;color:#4c5c73;font-size:14px;">
                  Keep this code private. If you didn’t request it, you can ignore this email.
                </p>
                """.formatted(escape(code), escape(EXPIRY.format(expiresAt)));
        String subject = recovery ? title : "Your newsroom sign-in code";
        String tag = recovery ? "password-recovery" : "newsroom-login";
        return new MailMessage(recipient, subject + " | " + PublicationBrand.DISPLAY_NAME, render(title, preview, body), tag);
    }

    String review(String details, URI link) {
        String body = paragraph(details) + paragraph("Sign in as an administrator to review the pending contributions.")
                + "<a href=\"" + escape(link.toASCIIString()) + "\" style=\"display:inline-block;background-color:#082669;"
                + "color:#ffffff;padding:11px 18px;border-radius:6px;text-decoration:none;font-weight:bold;\">Open review queue</a>";
        return render("Daily editorial review", "Contributions are ready for editorial review.", body);
    }

    private String render(String title, String preview, String body) {
        Map<String, String> slots = Map.of("title", escape(title), "preview", escape(preview),
                "site", escape(site), "body", body, "footer", "");
        return SLOT.matcher(template).replaceAll(match -> Matcher.quoteReplacement(slots.get(match.group(1))));
    }

    private static String paragraph(String text) {
        return "<p style=\"margin:0 0 16px;\">" + escape(text) + "</p>";
    }

    private static String escape(String text) {
        return HtmlUtils.htmlEscape(text, StandardCharsets.UTF_8.name());
    }
}
