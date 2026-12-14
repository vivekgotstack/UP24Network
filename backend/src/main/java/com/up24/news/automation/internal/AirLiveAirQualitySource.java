package com.up24.news.automation.internal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Component
class AirLiveAirQualitySource implements AutomationSource {
    static final String ORIGIN = "https://airlive.tracsa.co.in";
    static final String PATH = "/api/v1/aqi";
    private static final int MAX_BYTES = 512 * 1024;
    private static final int MAX_INDEX = 10000;
    private static final BigDecimal MAX_PM25 = BigDecimal.valueOf(10000);
    private final Cache<String, List<AirQualityReadings.Snapshot>> snapshots = Caffeine.newBuilder()
            .maximumSize(1).expireAfterWrite(Duration.ofMinutes(5)).build();
    private final ObjectMapper json;
    private final AirQualityReadings readings;
    private final Clock clock;
    private final RestClient http;

    AirLiveAirQualitySource(ObjectMapper json, AirQualityReadings readings, Clock clock) {
        this.json = json;
        this.readings = readings;
        this.clock = clock;
        var requests = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(4)).build());
        requests.setReadTimeout(Duration.ofSeconds(10));
        http = RestClient.builder().baseUrl(ORIGIN).requestFactory(requests)
                .defaultHeader(HttpHeaders.USER_AGENT, "TheMorningExpress/1.0 (+https://themorningexpres.com/aqi-india)")
                .build();
    }

    @Override public String key() { return "aqi"; }
    @Override public int minIntervalMinutes() { return 60; }
    @Override public int maxIntervalMinutes() { return 360; }
    @Override public Status status() {
        return new Status(true, "Free, keyless AirLive feed. Values use the US AQI scale and come from ground stations or an atmospheric model.");
    }

    @Override public Prepared prepare() {
        var batch = snapshots.get(PATH, ignored -> fetch());
        return () -> readings.save(batch);
    }

    @Override public String resultMessage(int count) {
        return count == 0 ? "AirLive checked. Existing readings retained."
                : "Updated AirLive readings for " + count + " cities.";
    }

    private List<AirQualityReadings.Snapshot> fetch() {
        Set<String> cities = readings.locations().stream().map(AirQualityReadings.Location::key)
                .collect(Collectors.toUnmodifiableSet());
        return http.get().uri(PATH).accept(MediaType.APPLICATION_JSON).exchange((request, response) -> {
            var status = response.getStatusCode();
            if (!status.is2xxSuccessful()) {
                throw new RestClientResponseException("AirLive returned an HTTP error.", status, "", null, null, null);
            }
            byte[] body = response.getBody().readNBytes(MAX_BYTES + 1);
            if (body.length > MAX_BYTES) throw new IllegalStateException("AirLive response exceeded its size limit.");
            return decode(json.readTree(body), cities, clock.instant());
        });
    }

    static List<AirQualityReadings.Snapshot> decode(JsonNode payload, Set<String> cities, Instant now) {
        if (payload == null || !payload.path("items").isArray()) {
            throw new IllegalStateException("AirLive response did not contain a city list.");
        }
        var result = new LinkedHashMap<String, AirQualityReadings.Snapshot>();
        for (var item : payload.path("items")) {
            String key = item.path("slug").asText();
            if (!cities.contains(key) || !"IN".equals(item.path("country").asText())
                    || !"city".equals(item.path("kind").asText())) continue;
            var aqi = item.path("usAqi");
            if (!aqi.isIntegralNumber() || !aqi.canConvertToInt() || aqi.intValue() < 0 || aqi.intValue() > MAX_INDEX) continue;
            var method = switch (item.path("source").asText()) {
                case "ground stations" -> AirQualityReadings.Method.GROUND_STATIONS;
                case "atmospheric model" -> AirQualityReadings.Method.ATMOSPHERIC_MODEL;
                default -> null;
            };
            if (method == null) continue;
            Instant updatedAt;
            try { updatedAt = Instant.parse(item.path("updated").asText()); }
            catch (DateTimeParseException invalid) { continue; }
            if (updatedAt.isBefore(now.minus(AirQualityReadings.MAX_AGE)) || updatedAt.isAfter(now.plusSeconds(600))) continue;

            var reading = new AirQualityReadings.Snapshot(key, updatedAt, aqi.intValue(), pm25(item.path("pm25")), method);
            result.merge(key, reading, (previous, next) -> next.updatedAt().isAfter(previous.updatedAt()) ? next : previous);
        }
        if (result.isEmpty()) throw new IllegalStateException("AirLive returned no usable recent readings for configured cities.");
        return List.copyOf(result.values());
    }

    private static BigDecimal pm25(JsonNode value) {
        if (!value.isNumber() || !Double.isFinite(value.doubleValue())) return null;
        BigDecimal concentration = BigDecimal.valueOf(value.doubleValue());
        return concentration.signum() >= 0 && concentration.compareTo(MAX_PM25) <= 0
                ? concentration.setScale(1, RoundingMode.HALF_UP) : null;
    }
}
