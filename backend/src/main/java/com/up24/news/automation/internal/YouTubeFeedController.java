package com.up24.news.automation.internal;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@RestController
class YouTubeFeedController {
    private final YouTubeFeed feed;

    YouTubeFeedController(YouTubeFeed feed) { this.feed = feed; }

    @GetMapping("/api/youtube-feed")
    List<YouTubeFeedVideo> latest(@RequestParam(required = false) List<String> exclude) {
        return feed.visible(exclude == null ? Set.of() : exclude.stream().limit(48).collect(Collectors.toUnmodifiableSet()));
    }
}
