package com.up24.news.media.internal;

import com.up24.news.article.ArticleMediaUsage;
import com.up24.news.article.ArticlePurged;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import java.util.Objects;
import java.util.UUID;

@Component
class OrphanedArticleMedia {
    private final MediaService images;
    private final VideoService videos;
    private final MediaStore media;
    private final VideoStore videoStore;

    OrphanedArticleMedia(MediaService images,VideoService videos,MediaStore media,VideoStore videoStore) {
        this.images=images;this.videos=videos;this.media=media;this.videoStore=videoStore;
    }

    @EventListener
    public void afterPurge(ArticlePurged event) {
        event.mediaUrls().stream().map(ArticleMediaUsage::managedPath).filter(Objects::nonNull).distinct().sorted().forEach(path -> {
            if (path.endsWith(".webp")) images.queueOrphan(path.substring(7,71),true);
            else videos.queueOrphan(UUID.fromString(path.substring(14,50)),true);
        });
    }

    void sweep() {
        media.dueOrphans().forEach(id -> images.queueOrphan(id,false));
        videoStore.dueOrphans().forEach(id -> videos.queueOrphan(id,false));
    }
}
