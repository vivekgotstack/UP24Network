package com.up24.news.automation.internal;

import java.time.Instant;

record YouTubeFeedVideo(String id, String title, String image, Instant publishedAt) {}
