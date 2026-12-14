package com.up24.news.automation.internal;

import com.fasterxml.jackson.annotation.JsonGetter;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
class AirQualityReadings {
    static final Duration MAX_AGE = Duration.ofHours(24);
    private static final Duration STALE_AFTER = Duration.ofHours(3);
    record Location(String key, String state, String city, String englishCity, boolean featured) {}
    enum Method { GROUND_STATIONS, ATMOSPHERIC_MODEL }
    record Snapshot(String key, Instant updatedAt, int aqi, BigDecimal pm25, Method method) {}
    record City(String key, String state, String city, String englishCity, boolean featured, Integer aqi,
                BigDecimal pm25, Method method, Instant observedAt, boolean stale) {
        // The previous reader image expects this field during a frontend/backend rollout.
        @JsonGetter("stations") public List<Object> stations() { return List.of(); }
    }

    private final JdbcTemplate jdbc;
    private final AirQualityCache cache;
    private final List<Location> locations;

    AirQualityReadings(JdbcTemplate jdbc, ObjectMapper json, AirQualityCache cache) throws IOException {
        this.jdbc = jdbc;
        this.cache = cache;
        try (var resource = new ClassPathResource("automation/air-quality-locations.json").getInputStream()) {
            locations = List.copyOf(json.readValue(resource, new TypeReference<List<Location>>() {}));
        }
    }

    List<Location> locations() { return locations; }

    List<City> latest(Instant now) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM automation_job WHERE job_key = 'aqi' AND enabled)", Boolean.class))) return List.of();
        Instant oldest = now.minus(MAX_AGE);
        Instant freshSince = now.minus(STALE_AFTER);
        Map<String, Snapshot> byCity = new HashMap<>();
        for (var snapshot : cache.read(this::load)) {
            if (!snapshot.updatedAt().isBefore(oldest)) byCity.put(snapshot.key(), snapshot);
        }
        return locations.stream().map(location -> {
            var reading = byCity.get(location.key());
            return reading == null
                    ? new City(location.key(), location.state(), location.city(), location.englishCity(), location.featured(),
                        null, null, null, null, false)
                    : new City(location.key(), location.state(), location.city(), location.englishCity(), location.featured(),
                        reading.aqi(), reading.pm25(), reading.method(), reading.updatedAt(), !reading.updatedAt().isAfter(freshSince));
        }).toList();
    }

    private List<Snapshot> load() {
        return jdbc.query("SELECT location_key, updated_at, aqi, pm25, method FROM air_quality_reading", (row, index) ->
                new Snapshot(row.getString(1), row.getTimestamp(2).toInstant(), row.getInt(3),
                        row.getBigDecimal(4), Method.valueOf(row.getString(5))));
    }

    int save(List<Snapshot> readings) {
        if (readings.isEmpty()) return 0;
        var changes = jdbc.batchUpdate("""
                INSERT INTO air_quality_reading (location_key, updated_at, aqi, pm25, method) VALUES (?,?,?,?,?)
                ON CONFLICT (location_key) DO UPDATE
                SET updated_at=excluded.updated_at, aqi=excluded.aqi, pm25=excluded.pm25, method=excluded.method
                WHERE excluded.updated_at >= air_quality_reading.updated_at
                  AND (excluded.updated_at, excluded.aqi, excluded.pm25, excluded.method) IS DISTINCT FROM
                      (air_quality_reading.updated_at, air_quality_reading.aqi, air_quality_reading.pm25, air_quality_reading.method)
                """, readings, readings.size(), (statement, reading) -> {
            statement.setString(1, reading.key());
            statement.setTimestamp(2, Timestamp.from(reading.updatedAt()));
            statement.setInt(3, reading.aqi());
            statement.setBigDecimal(4, reading.pm25());
            statement.setString(5, reading.method().name());
        });
        int changed = (int) java.util.Arrays.stream(changes).flatMapToInt(java.util.Arrays::stream).filter(count -> count != 0).count();
        if (changed > 0) {
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override public void afterCommit() { cache.invalidate(); }
                });
            } else {
                cache.invalidate();
            }
        }
        return changed;
    }
}
