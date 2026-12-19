package com.up24.news.article;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Public read contract. Other modules may use this without depending on storage. */
public record ArticleView(
        String slug,
        String title,
        String summary,
        String category,
        String city,
        String author,
        Instant publishedAt,
        int readingMinutes,
        String image,
        String imageAlt,
        String videoUrl,
        List<String> paragraphs,
        boolean demo,
        String youtubeId,
        boolean breaking,
        String sourceUrl,
        String reelUrl,
        int editionNumber,
        UUID continuationRootId,
        String continuationOfSlug,
        English english,
        String updatedBy,
        List<String> tags,
        String mediaCredit,
        UUID id,
        List<GalleryItem> gallery
) {
    public ArticleView {
        tags = tags == null ? List.of() : List.copyOf(tags);
        gallery = gallery == null ? List.of() : List.copyOf(gallery);
    }

    public record GalleryItem(String url, String caption) {}

    /** Feed projections include the translated headline and summary with an empty paragraph list. */
    public record English(String title, String summary, List<String> paragraphs, String imageAlt) {}

    public ArticleView(String slug, String title, String summary, String category, String city, String author,
                       Instant publishedAt, int readingMinutes, String image, String imageAlt, String videoUrl,
                       List<String> paragraphs, boolean demo, String youtubeId, boolean breaking, String sourceUrl,
                       String reelUrl, int editionNumber, UUID continuationRootId, String continuationOfSlug) {
        this(slug, title, summary, category, city, author, publishedAt, readingMinutes, image, imageAlt, videoUrl,
                paragraphs, demo, youtubeId, breaking, sourceUrl, reelUrl, editionNumber, continuationRootId,
                continuationOfSlug, null, null, List.of(), null, null, List.of());
    }
    public ArticleView(String slug, String title, String summary, String category, String city, String author,
                       Instant publishedAt, int readingMinutes, String image, String imageAlt, String videoUrl,
                       List<String> paragraphs, boolean demo, String youtubeId, boolean breaking, String sourceUrl,
                       String reelUrl) {
        this(slug, title, summary, category, city, author, publishedAt, readingMinutes, image, imageAlt, videoUrl,
                paragraphs, demo, youtubeId, breaking, sourceUrl, reelUrl, 1, null, null);
    }
    public ArticleView(String slug, String title, String summary, String category, String city, String author,
                       Instant publishedAt, int readingMinutes, String image, String imageAlt, String videoUrl,
                       List<String> paragraphs, boolean demo, String youtubeId, boolean breaking, String sourceUrl) {
        this(slug, title, summary, category, city, author, publishedAt, readingMinutes, image, imageAlt, videoUrl,
                paragraphs, demo, youtubeId, breaking, sourceUrl, null);
    }
}
