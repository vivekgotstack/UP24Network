package com.up24.news.automation.internal;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AirLiveAirQualityTest {
    private final ObjectMapper json = new ObjectMapper();
    private static final Instant NOW = Instant.parse("2026-12-14T05:15:00Z");

    @Test void matchesIndianCitiesAndKeepsTheNewestValidEstimate() throws Exception {
        var data = json.readTree("""
                {"items":[
                  {"slug":"lucknow","kind":"city","country":"IN","source":"atmospheric model",
                   "updated":"2026-12-14T05:12:00Z","usAqi":0,"pm25":0},
                  {"slug":"lucknow","kind":"city","country":"IN","source":"ground stations",
                   "updated":"2026-12-14T04:12:00Z","usAqi":187,"pm25":125.2},
                  {"slug":"delhi","kind":"city","country":"IN","source":"ground stations",
                   "updated":"2026-12-14T05:12:00Z","usAqi":181,"pm25":113.6},
                  {"slug":"noida","kind":"city","country":"IN","source":"ground stations",
                   "updated":"2026-12-12T05:12:00Z","usAqi":190,"pm25":133},
                  {"slug":"meerut","kind":"city","country":"IN","source":"ground stations",
                   "updated":"2026-12-14T05:12:00Z","usAqi":"176"},
                  {"slug":"agra","kind":"city","country":"US","source":"ground stations",
                   "updated":"2026-12-14T05:12:00Z","usAqi":85},
                  {"slug":"kanpur","kind":"area","country":"IN","source":"ground stations",
                   "updated":"2026-12-14T05:12:00Z","usAqi":99},
                  {"slug":"patna","kind":"city","country":"IN","source":"unknown",
                   "updated":"2026-12-14T05:12:00Z","usAqi":145}
                ]}
                """);
        var cities = Set.of("lucknow", "delhi", "noida", "meerut", "agra", "kanpur", "patna");
        Instant updated = Instant.parse("2026-12-14T05:12:00Z");
        assertThat(AirLiveAirQualitySource.decode(data, cities, NOW)).isEqualTo(List.of(
                new AirQualityReadings.Snapshot("lucknow", updated, 0, new BigDecimal("0.0"), AirQualityReadings.Method.ATMOSPHERIC_MODEL),
                new AirQualityReadings.Snapshot("delhi", updated, 181, new BigDecimal("113.6"), AirQualityReadings.Method.GROUND_STATIONS)));
    }

    @Test void rejectsBlankAndUnexpectedPayloads() throws Exception {
        for (String payload : List.of("{\"items\":[]}", "{\"error\":\"feed unavailable\"}")) {
            var parsed = json.readTree(payload);
            assertThatThrownBy(() -> AirLiveAirQualitySource.decode(parsed, Set.of("lucknow"), NOW))
                    .isInstanceOf(IllegalStateException.class);
        }
    }
}
