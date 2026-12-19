package com.up24.news.article.internal;

import com.up24.news.publication.Publication;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
class BreakingNewsExpiry {
    // Use the database clock for both article writes and reads. The uncorrelated
    // settings lookup is evaluated once per query, even for a full page of results.
    static final String CUTOFF = """
            (CURRENT_TIMESTAMP - INTERVAL '1 hour' * COALESCE(
                (SELECT (content->>'breakingExpiryHours')::integer FROM publication_settings WHERE id=1), 24))
            """;
    private static final String START = "COALESCE(breaking_since, published_at)";
    static final String ACTIVE = "breaking AND " + START + " > " + CUTOFF;
    record Expired() {}

    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;

    BreakingNewsExpiry(JdbcTemplate jdbc, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.events = events;
    }

    // Reads apply the deadline independently. Clear flags without creating revisions.
    @Scheduled(fixedDelay = 60000, initialDelay = 10000)
    @Transactional
    public void expire() {
        clearThrough(CUTOFF);
    }

    @EventListener
    public void expiryChanged(Publication.BreakingExpiryChanged event) {
        // Never revive tags that expired since the last sweep, even when extending the window.
        clearThrough("CURRENT_TIMESTAMP - ? * INTERVAL '1 hour'", Math.min(event.previousHours(), event.hours()));
    }

    private void clearThrough(String cutoff, Object... parameters) {
        int cleared = jdbc.update("UPDATE article_record SET breaking=FALSE, breaking_since=NULL "
                + "WHERE breaking AND " + START + " <= " + cutoff, parameters);
        if (cleared > 0) events.publishEvent(new Expired());
    }
}
