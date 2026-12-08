package com.up24.news.media.internal;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class MediaDeletionScheduler {
    private final MediaStore media;
    private final UnusedMediaCleanup cleanup;
    private final OrphanedArticleMedia orphans;
    MediaDeletionScheduler(MediaStore media,UnusedMediaCleanup cleanup,OrphanedArticleMedia orphans) {
        this.media=media;this.cleanup=cleanup;this.orphans=orphans;
    }
    @Scheduled(fixedDelayString="${up24.media.cleanup.interval-ms:60000}",initialDelayString="${up24.media.cleanup.interval-ms:60000}")
    public void retry() {
        media.dueDeletions().stream().map(MediaStore.Deletion::id).distinct().forEach(cleanup::removeIfUnreferenced);
        orphans.sweep();
    }
}
