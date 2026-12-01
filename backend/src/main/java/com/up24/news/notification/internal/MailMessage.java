package com.up24.news.notification.internal;

record MailMessage(String recipient, String subject, String html, String tag) {
    @Override public String toString() { return "MailMessage[redacted]"; }
}
