package com.up24.news.automation.internal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

@Component
class CpcbAirQualitySource implements AutomationSource {
    static final Duration MAX_AGE = Duration.ofHours(24);
    static final Duration STALE_AFTER = Duration.ofHours(3);
    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter OBSERVED_AT = DateTimeFormatter
            .ofPattern("dd-MM-uuuu HH:mm:ss", Locale.ROOT).withResolverStyle(ResolverStyle.STRICT);
    private static final Set<String> POLLUTANTS = Set.of("PM2.5", "PM10", "NO2", "SO2", "CO", "O3", "NH3", "PB");
    private final CpcbAirQualityClient client;
    private final AirQualityReadings readings;
    private final Clock clock;
    private final boolean configured;

    CpcbAirQualitySource(ObjectMapper json, AirQualityReadings readings, Clock clock,
                         @Value("${up24.providers.cpcb.api-key:}") String apiKey) {
        client = new CpcbAirQualityClient(json, apiKey.strip());
        this.readings = readings;
        this.clock = clock;
        configured = !apiKey.isBlank();
    }

    @Override public String key() { return "aqi"; }
    @Override public int minIntervalMinutes() { return 60; }
    @Override public int maxIntervalMinutes() { return 360; }
    @Override public Status status() {
        return new Status(configured, configured
                ? "CPCB station readings from data.gov.in. The feed does not specify the units or averaging periods needed to calculate India’s National AQI."
                : "Set CPCB_API_KEY in the backend environment to fetch CPCB station readings.");
    }

    @Override public Prepared prepare() {
        var records = client.records();
        var snapshots = decode(readings.locations(), records, clock.instant());
        return () -> readings.save(snapshots);
    }

    @Override public String resultMessage(int count) {
        return count == 0 ? "No newer CPCB readings found. Previous observations were retained."
                : "Updated CPCB station readings for " + count + " cities.";
    }

    static List<AirQualityReadings.Snapshot> decode(List<AirQualityReadings.Location> locations,
                                                   List<JsonNode> records, Instant now) {
        var catalogue = new LinkedHashMap<String, String>();
        for (var location : locations) {
            for (String city : location.sourceCities()) {
                catalogue.put(place(location.sourceState(), city), location.key());
            }
        }
        Map<String, Map<String, StationRows>> cities = new LinkedHashMap<>();
        for (var row : records) {
            if (!"india".equals(normalize(row.path("country").asText()))) continue;
            String key = catalogue.get(place(row.path("state").asText(), row.path("city").asText()));
            if (key == null) continue;
            String station = row.path("station").asText().strip();
            if (station.isEmpty() || station.length() > 240 || station.codePoints().anyMatch(Character::isISOControl)) continue;
            Instant observedAt = observationTime(row.path("last_update").asText().strip());
            if (observedAt == null || observedAt.isBefore(now.minus(MAX_AGE))
                    || observedAt.isAfter(now.plus(Duration.ofMinutes(10)))) continue;
            String pollutant = row.path("pollutant_id").asText().strip().toUpperCase(Locale.ROOT);
            if ("OZONE".equals(pollutant)) pollutant = "O3";
            if (!POLLUTANTS.contains(pollutant)) continue;
            var value = reportedAverage(row);
            if (value == null) continue;
            var stations = cities.computeIfAbsent(key, ignored -> new TreeMap<>());
            var current = stations.get(station);
            if (current == null || observedAt.isAfter(current.observedAt)) {
                current = new StationRows(observedAt);
                stations.put(station, current);
            }
            if (observedAt.equals(current.observedAt)) current.add(pollutant, value);
        }
        var snapshots = new ArrayList<AirQualityReadings.Snapshot>();
        cities.forEach((city, rows) -> {
            var stations = rows.entrySet().stream()
                    .filter(entry -> !entry.getValue().values.isEmpty())
                    .map(entry -> new AirQualityReadings.Station(entry.getKey(), entry.getValue().observedAt,
                            Map.copyOf(entry.getValue().values)))
                    .toList();
            stations.stream().map(AirQualityReadings.Station::observedAt).max(Instant::compareTo)
                    .ifPresent(latest -> snapshots.add(new AirQualityReadings.Snapshot(city, latest, stations)));
        });
        return snapshots;
    }

    private static final class StationRows {
        private final Instant observedAt;
        private final Map<String, BigDecimal> values = new TreeMap<>();
        private final Set<String> conflicts = new java.util.HashSet<>();

        private StationRows(Instant observedAt) { this.observedAt = observedAt; }

        private void add(String pollutant, BigDecimal value) {
            if (conflicts.contains(pollutant)) return;
            var previous = values.putIfAbsent(pollutant, value);
            if (previous != null && previous.compareTo(value) != 0) {
                values.remove(pollutant);
                conflicts.add(pollutant);
            }
        }
    }

    private static BigDecimal reportedAverage(JsonNode row) {
        // The current feed uses avg_value. Earlier responses used pollutant_avg.
        var value = row.get("avg_value");
        if (value == null) value = row.path("pollutant_avg");
        String raw = value.asText().strip();
        // The feed does not establish whether this is a concentration or a sub-index.
        return raw.matches("[0-9]{1,8}(\\.[0-9]{1,8})?") ? new BigDecimal(raw) : null;
    }

    private static Instant observationTime(String raw) {
        try { return Instant.parse(raw); }
        catch (DateTimeParseException ignored) {
            try { return LocalDateTime.parse(raw, OBSERVED_AT).atZone(INDIA).toInstant(); }
            catch (DateTimeParseException invalid) { return null; }
        }
    }

    private static String place(String state, String city) {
        return normalize(state) + ":" + normalize(city);
    }

    private static String normalize(String value) {
        return value.trim().replaceAll("[\\s_]+", " ").toLowerCase(Locale.ROOT);
    }
}
