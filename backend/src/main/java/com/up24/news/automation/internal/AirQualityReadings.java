package com.up24.news.automation.internal;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.math.BigDecimal;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
class AirQualityReadings {
    record Location(String key, String state, String city, String sourceState, List<String> sourceCities, boolean featured) {}
    record Station(String name, Instant observedAt, Map<String, BigDecimal> reportedAverages) {}
    record Snapshot(String key, Instant observedAt, List<Station> stations) {}
    record City(String key, String state, String city, boolean featured, Integer aqi, Instant observedAt,
                boolean stale, List<Station> stations) {}
    private static final TypeReference<List<Station>> STATIONS = new TypeReference<>() {};

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final CpcbAirQualityCache cache;
    private final List<Location> locations;

    AirQualityReadings(JdbcTemplate jdbc, ObjectMapper json, CpcbAirQualityCache cache) throws IOException {
        this.jdbc = jdbc;
        this.json = json;
        this.cache = cache;
        try (var resource = new ClassPathResource("automation/air-quality-locations.json").getInputStream()) {
            locations = List.copyOf(json.readValue(resource, new TypeReference<List<Location>>() {}));
        }
    }

    List<Location> locations() { return locations; }

    List<City> latest(Instant now) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM automation_job WHERE job_key = 'aqi' AND enabled)", Boolean.class))) return List.of();
        Instant oldest = now.minus(CpcbAirQualitySource.MAX_AGE);
        Instant freshSince = now.minus(CpcbAirQualitySource.STALE_AFTER);
        var stationsByCity = new HashMap<String, List<Station>>();
        for (var snapshot : cache.read(this::load)) {
            if (snapshot.observedAt().isBefore(oldest)) continue;
            var stations = snapshot.stations().stream().filter(station -> !station.observedAt().isBefore(oldest)).toList();
            if (!stations.isEmpty()) stationsByCity.put(snapshot.key(), stations);
        }
        if (stationsByCity.isEmpty()) return List.of();
        return locations.stream().map(location -> {
            var stations = stationsByCity.getOrDefault(location.key(), List.of());
            Instant observed = stations.stream().map(Station::observedAt).max(Instant::compareTo).orElse(null);
            // The source does not provide enough metadata to derive or certify an Indian AQI.
            return new City(location.key(), location.state(), location.city(), location.featured(), null, observed,
                    observed != null && !observed.isAfter(freshSince), stations);
        }).toList();
    }

    private List<Snapshot> load() {
        return jdbc.query("SELECT location_key, observed_at, stations FROM air_quality_reading", (row, index) -> {
            try {
                return new Snapshot(row.getString(1), row.getTimestamp(2).toInstant(), json.readValue(row.getString(3), STATIONS));
            } catch (JsonProcessingException failure) {
                throw new SQLException("Invalid stored CPCB station snapshot.", failure);
            }
        });
    }

    int save(List<Snapshot> readings) {
        if (readings.isEmpty()) return 0;
        var changes = jdbc.batchUpdate("""
                INSERT INTO air_quality_reading (location_key, observed_at, stations) VALUES (?,?,CAST(? AS jsonb))
                ON CONFLICT (location_key) DO UPDATE SET observed_at=excluded.observed_at, stations=excluded.stations
                WHERE excluded.observed_at >= air_quality_reading.observed_at
                  AND (excluded.observed_at, excluded.stations) IS DISTINCT FROM
                      (air_quality_reading.observed_at, air_quality_reading.stations)
                """, readings, readings.size(), (statement, reading) -> {
            statement.setString(1, reading.key());
            statement.setTimestamp(2, Timestamp.from(reading.observedAt()));
            try {
                statement.setString(3, json.writeValueAsString(reading.stations()));
            } catch (JsonProcessingException failure) {
                throw new SQLException("Cannot encode CPCB station snapshot.", failure);
            }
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
