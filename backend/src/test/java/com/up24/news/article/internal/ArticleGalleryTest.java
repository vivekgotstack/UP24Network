package com.up24.news.article.internal;

import com.up24.news.article.ArticleDesk;
import com.up24.news.article.ArticleView.GalleryItem;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ArticleGalleryTest {
    private static final String PHOTO = "/media/" + "a".repeat(64) + ".webp";

    private ArticleDesk.Input report(String lead, List<GalleryItem> gallery) {
        return new ArticleDesk.Input("Report", "report", "Summary", "India", "", lead, "Lead",
                null, null, "Report text", null, "", "", null, null, null, List.of(), null, null, gallery);
    }

    @Test void preservesOrderAndDistinguishesLegacySavesFromRemoval() {
        var clip = new GalleryItem("/media/videos/" + UUID.randomUUID() + ".mp4", null);
        var photo = new GalleryItem(PHOTO, "  नगर बस  ");
        assertThat(ArticleFieldPolicy.gallery(report(null, List.of(clip, photo))))
                .containsExactly(new GalleryItem(clip.url(), ""), new GalleryItem(PHOTO, "नगर बस"));
        assertThat(ArticleFieldPolicy.gallery(report(null, null))).isNull();
        assertThat(ArticleFieldPolicy.gallery(report(null, List.of()))).isEmpty();
    }

    @Test void rejectsDuplicateLeadOrGalleryItemsAndInvalidCaptionsOrUrls() {
        var photo = new GalleryItem(PHOTO, "Platform");
        var tooMany = IntStream.range(0, 13)
                .mapToObj(i -> new GalleryItem("/media/videos/" + UUID.randomUUID() + ".mp4", "")).toList();
        for (var request : List.of(
                report("https://themorningexpres.com" + PHOTO + "?v=1", List.of(photo)),
                report(null, List.of(photo, photo)),
                report(null, List.of(new GalleryItem("https://invalid.example" + PHOTO, ""))),
                report(null, List.of(new GalleryItem(PHOTO, "a\nb"))),
                report(null, List.of(new GalleryItem(PHOTO, "a".repeat(501)))),
                report(null, tooMany))) {
            assertThatThrownBy(() -> ArticleFieldPolicy.gallery(request))
                    .isInstanceOf(ResponseStatusException.class);
        }
    }
}
