package com.up24.news.article.internal;

import com.up24.news.article.ArticleIndex;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.util.List;

@Service
class JdbcArticleIndex implements ArticleIndex {
    private static final int PAGE_SIZE=1000;
    private final JdbcTemplate jdbc;
    JdbcArticleIndex(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    @Cacheable(cacheNames="article-discovery",key="'sitemap-manifest'",condition="@articleCacheInvalidation.readable()")
    @Override public Manifest manifest() {
        long count=jdbc.queryForObject("SELECT count(*) FROM article_record WHERE status='PUBLISHED' AND published_at<=CURRENT_TIMESTAMP AND "
                + ArticleStore.EDITORIAL_LISTINGS,Long.class);
        return new Manifest(count,(int)Math.min(Integer.MAX_VALUE,(count+PAGE_SIZE-1)/PAGE_SIZE));
    }
    @Cacheable(cacheNames="article-discovery",key="'sitemap-page-' + #page",condition="@articleCacheInvalidation.readable()")
    @Override public List<Entry> page(int page) {
        if(page<1 || page>1_000_000) throw new IllegalArgumentException("Invalid sitemap page.");
        return jdbc.query("""
                SELECT slug,updated_at FROM article_record WHERE status='PUBLISHED' AND published_at<=CURRENT_TIMESTAMP AND %s
                ORDER BY published_at,id LIMIT ? OFFSET ?
                """.formatted(ArticleStore.EDITORIAL_LISTINGS),(row,index)->new Entry(row.getString("slug"),row.getTimestamp("updated_at").toInstant()),PAGE_SIZE,(long)(page-1)*PAGE_SIZE);
    }

    @Cacheable(cacheNames = "article-discovery", key = "'news-sitemap'", condition = "@articleCacheInvalidation.readable()")
    @Override public List<RecentNews> recentNews() {
        // Google accepts 1,000 news items per sitemap.
        return jdbc.query("""
                SELECT slug, title, published_at FROM article_record
                WHERE status = 'PUBLISHED' AND published_at <= CURRENT_TIMESTAMP
                  AND published_at >= CURRENT_TIMESTAMP - INTERVAL '48 hours'
                  AND %s AND %s
                ORDER BY published_at DESC, id DESC LIMIT ?
                """.formatted(ArticleStore.WRITTEN_REPORTS, ArticleStore.EDITORIAL_LISTINGS), (row, index) -> new RecentNews(row.getString("slug"), row.getString("title"),
                row.getTimestamp("published_at").toInstant()), PAGE_SIZE);
    }
}
