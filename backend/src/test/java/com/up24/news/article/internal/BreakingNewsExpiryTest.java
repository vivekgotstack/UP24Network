package com.up24.news.article.internal;

import com.up24.news.article.ArticleDesk;
import com.up24.news.article.ArticleLifecycle;
import com.up24.news.article.ArticleQuery;
import com.up24.news.article.ArticleView;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = "up24.automation.scheduling-enabled=false")
@Transactional
class BreakingNewsExpiryTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired ArticleDesk desk;
    @Autowired ArticleLifecycle lifecycle;
    @Autowired BreakingNewsExpiry expiry;
    @Autowired ArticleEditionLeads leads;
    private final String section = "breaking-" + UUID.randomUUID();

    private UUID published(int hoursAgo) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO article_record(id,slug,title,summary,category,author,status,published_at,breaking)
                VALUES (?,?,?,'Summary',?,'Desk','PUBLISHED',CURRENT_TIMESTAMP - ? * INTERVAL '1 hour',TRUE)
                """, id, section + "-" + hoursAgo, "Report " + hoursAgo, section, hoursAgo);
        return id;
    }

    @Test void breakingPagesReturnNewestActiveReportsAndExcludeTheDeadlineBeforeCleanup() {
        UUID expired = published(24);
        for (int age : List.of(23, 5, 3, 1, 2, 4)) published(age);
        for (int limit : List.of(3, 4, 5)) {
            var page = desk.browse(new ArticleQuery(List.of(section), null, "", "", false, false, 1, limit, null, true));
            assertThat(page.total()).isEqualTo(6);
            assertThat(page.items()).extracting(ArticleView::title)
                    .containsExactlyElementsOf(List.of("Report 1", "Report 2", "Report 3", "Report 4", "Report 5").subList(0, limit));
            assertThat(page.items()).allMatch(ArticleView::breaking);
        }
        assertThat(desk.find(expired).orElseThrow().article().breaking()).isFalse();
        assertThat(desk.findPublished(section + "-24").orElseThrow().breaking()).isFalse();
        assertThat(desk.published()).filteredOn(article -> article.id().equals(expired))
                .singleElement().satisfies(article -> assertThat(article.breaking()).isFalse());
        assertThat(lifecycle.browse(null, "PUBLISHED", section, 1, 12).items())
                .filteredOn(row -> row.id().equals(expired)).singleElement()
                .satisfies(row -> assertThat(row.article().breaking()).isFalse());
    }

    @Test void expiringTheTagPreservesPlacementAndEditVersionAndAllowsFreshMarking() {
        UUID id = published(48);
        leads.change(id, new ArticleEditionLeads.Change(ArticleEditionLeads.Placement.SECTION, true, 0L));
        var before = desk.find(id).orElseThrow();
        expiry.expire();
        assertThat(jdbc.queryForObject("SELECT breaking FROM article_record WHERE id=?", Boolean.class, id)).isFalse();
        assertThat(desk.find(id).orElseThrow()).isEqualTo(before);
        assertThat(lifecycle.revisions(id)).isEmpty();
        assertThat(leads.current()).contains(new ArticleEditionLeads.Lead(section, id));
        var marked = desk.publish(id, before.version(), true, true);
        expiry.expire();
        assertThat(marked.article().publishedAt()).isEqualTo(before.article().publishedAt());
        assertThat(desk.find(id).orElseThrow().article().breaking()).isTrue();
        jdbc.update("UPDATE article_record SET breaking_since=CURRENT_TIMESTAMP - INTERVAL '24 hours' WHERE id=?", id);
        expiry.expire();
        assertThat(desk.find(id).orElseThrow().article().breaking()).isFalse();
        assertThat(desk.find(id).orElseThrow().version()).isEqualTo(marked.version());
    }

    @Test void staleImportsDoNotRestoreExpiredTagsOnRefresh() {
        var input = new ArticleDesk.Imported(section, section, "Old headline", "Summary", "India", "Lucknow",
                "/images/newsroom.jpg", "Newsroom", null, null, List.of("Text"),
                Instant.now().minusSeconds(90000), true, null, "");
        assertThat(desk.importPublished(input)).isTrue();
        expiry.expire();
        assertThat(desk.importPublished(input)).isFalse();
        assertThat(desk.findPublished(section).orElseThrow().breaking()).isFalse();
    }

    @Test void republishingAnActiveTagDoesNotResetItsDeadline() {
        UUID id = published(48);
        jdbc.update("UPDATE article_record SET breaking_since=CURRENT_TIMESTAMP - INTERVAL '23 hours' WHERE id=?", id);
        assertThat(desk.publish(id, 0, true, true).article().breaking()).isTrue();
        assertThat(jdbc.queryForObject("""
                SELECT breaking_since = CURRENT_TIMESTAMP - INTERVAL '23 hours' FROM article_record WHERE id=?
                """, Boolean.class, id)).isTrue();
    }
}
