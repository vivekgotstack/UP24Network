package com.up24.news.automation.internal;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
class YouTubeFeed {
    private static final Duration MAX_AGE = Duration.ofHours(6);
    private static final String KEY = "up24:youtube-channel:v1";
    private static final TypeReference<List<VideoOverride>> OVERRIDES = new TypeReference<>() {};
    private static final Snapshot EMPTY = new Snapshot(Instant.EPOCH, List.of());
    private record Snapshot(Instant fetchedAt, List<YouTubeFeedVideo> videos) {}

    record VideoOverride(@NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{11}") String videoId,
                         boolean hidden, @Min(1) @Max(100) Integer priority,
                         @Size(max = 200) String title) {}
    record Settings(@Min(1) @Max(9) int displayLimit,
                    @NotNull @Size(max = 100) List<@NotNull @Valid VideoOverride> overrides,
                    @NotNull @PositiveOrZero Long version) {}
    record Overview(Settings settings, List<YouTubeFeedVideo> uploads, Instant refreshedAt) {}

    private final JdbcTemplate jdbc;
    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final Clock clock;
    private final boolean shared;
    private volatile Snapshot local = EMPTY;

    YouTubeFeed(JdbcTemplate jdbc, StringRedisTemplate redis, ObjectMapper json, Clock clock,
                @Value("${up24.cache.redis-feed-enabled:false}") boolean shared) {
        this.jdbc = jdbc;
        this.redis = redis;
        this.json = json;
        this.clock = clock;
        this.shared = shared;
    }

    int refresh(List<YouTubeFeedVideo> uploads) {
        Instant now = clock.instant();
        var videos = uploads.stream().filter(video -> !video.publishedAt().isAfter(now))
                .sorted(Comparator.comparing(YouTubeFeedVideo::publishedAt).reversed().thenComparing(YouTubeFeedVideo::id))
                .limit(50)
                .toList();
        var snapshot = new Snapshot(now, videos);
        if (shared) redis.opsForValue().set(KEY, encode(snapshot), MAX_AGE);
        local = snapshot;
        return videos.size();
    }

    List<YouTubeFeedVideo> visible(Set<String> excluded) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM automation_job WHERE job_key='youtube' AND enabled)", Boolean.class))) return List.of();
        var latest = snapshot().videos();
        if (latest.isEmpty()) return List.of();
        var preferences = settings();
        var overrides = preferences.overrides().stream().collect(Collectors.toMap(VideoOverride::videoId, Function.identity()));
        return latest.stream()
                .filter(video -> !excluded.contains(video.id()))
                .filter(video -> !overrides.containsKey(video.id()) || !overrides.get(video.id()).hidden())
                .sorted(Comparator.comparingInt(video -> {
                    var override = overrides.get(video.id());
                    return override == null || override.priority() == null ? Integer.MAX_VALUE : override.priority();
                }))
                .limit(preferences.displayLimit())
                .map(video -> {
                    var override = overrides.get(video.id());
                    return override == null || override.title() == null ? video
                            : new YouTubeFeedVideo(video.id(), override.title(), video.image(), video.publishedAt());
                })
                .toList();
    }

    Overview overview() {
        var snapshot = snapshot();
        return new Overview(settings(), snapshot.videos(), snapshot == EMPTY ? null : snapshot.fetchedAt());
    }

    @Transactional
    Overview save(Settings input) {
        if (input.overrides().stream().map(VideoOverride::videoId).distinct().count() != input.overrides().size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use one override per YouTube upload.");
        }
        var overrides = input.overrides().stream().map(override -> {
            String title = override.title() == null || override.title().isBlank() ? null : override.title().strip();
            return new VideoOverride(override.videoId(), override.hidden(), override.priority(), title);
        }).filter(override -> override.hidden() || override.priority() != null || override.title() != null).toList();
        if (jdbc.update("""
                UPDATE youtube_feed_preferences SET display_limit=?, overrides=CAST(? AS jsonb), version=version+1
                WHERE id=1 AND version=?
                """, input.displayLimit(), encode(overrides), input.version()) != 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "YouTube feed settings changed. Reload before saving.");
        }
        return overview();
    }

    private Settings settings() {
        return Objects.requireNonNull(jdbc.queryForObject(
                "SELECT display_limit, overrides, version FROM youtube_feed_preferences WHERE id=1", (row, index) -> {
                    try {
                        return new Settings(row.getInt(1), json.readValue(row.getString(2), OVERRIDES), row.getLong(3));
                    } catch (JsonProcessingException failure) {
                        throw new SQLException("Invalid YouTube feed preferences.", failure);
                    }
                }));
    }

    private Snapshot snapshot() {
        Snapshot snapshot = local;
        if (shared) {
            try {
                String value = redis.opsForValue().get(KEY);
                if (value != null) {
                    snapshot = json.readValue(value, Snapshot.class);
                    local = snapshot;
                }
            } catch (JsonProcessingException | DataAccessException unavailable) {
                // The last process-local snapshot remains usable until it expires.
            }
        }
        return snapshot.fetchedAt().plus(MAX_AGE).isAfter(clock.instant()) ? snapshot : EMPTY;
    }

    private String encode(Object data) {
        try {
            return json.writeValueAsString(data);
        } catch (JsonProcessingException failure) {
            throw new IllegalStateException("Could not encode YouTube feed data.", failure);
        }
    }
}
