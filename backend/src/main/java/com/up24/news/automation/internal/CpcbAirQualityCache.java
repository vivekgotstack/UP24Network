package com.up24.news.automation.internal;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;

@Component
class CpcbAirQualityCache {
    private static final List<String> KEYS = List.of("up24:{cpcb-air-quality}:v1", "up24:{cpcb-air-quality}:v1:generation");
    private static final TypeReference<List<AirQualityReadings.Snapshot>> SNAPSHOTS = new TypeReference<>() {};
    private static final RedisScript<Long> STORE = RedisScript.of("""
            if (redis.call('GET', KEYS[2]) or '') == ARGV[1] then
              redis.call('SET', KEYS[1], ARGV[2], 'EX', 60)
              return 1
            end
            return 0
            """, Long.class);
    private static final RedisScript<Long> INVALIDATE = RedisScript.of("""
            redis.call('SET', KEYS[2], ARGV[1])
            return redis.call('DEL', KEYS[1])
            """, Long.class);

    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final boolean enabled;

    CpcbAirQualityCache(StringRedisTemplate redis, ObjectMapper json,
                       @Value("${up24.cache.redis-feed-enabled:false}") boolean enabled) {
        this.redis = redis;
        this.json = json;
        this.enabled = enabled;
    }

    List<AirQualityReadings.Snapshot> read(Supplier<List<AirQualityReadings.Snapshot>> load) {
        if (!enabled) return load.get();
        String generation;
        try {
            var entries = redis.opsForValue().multiGet(KEYS);
            if (entries == null) return load.get();
            if (entries.getFirst() != null) return json.readValue(entries.getFirst(), SNAPSHOTS);
            generation = Objects.toString(entries.get(1), "");
        } catch (JsonProcessingException | DataAccessException unavailable) {
            return load.get();
        }
        var snapshots = load.get();
        try {
            redis.execute(STORE, KEYS, generation, json.writeValueAsString(snapshots));
        } catch (JsonProcessingException | DataAccessException unavailable) {
            // PostgreSQL remains the source of truth during cache failures.
        }
        return snapshots;
    }

    void invalidate() {
        if (!enabled) return;
        try {
            redis.execute(INVALIDATE, KEYS, UUID.randomUUID().toString());
        } catch (DataAccessException unavailable) {
            // The previous entry expires after at most one minute.
        }
    }
}
