package com.up24.news.article;

import java.util.List;
import java.util.UUID;

public record ArticlePurged(UUID id, List<String> mediaUrls) {
    public ArticlePurged {
        mediaUrls = List.copyOf(mediaUrls);
    }
}
