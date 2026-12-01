package com.up24.news.automation.internal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.*;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class CpcbAirQualityTest {
    private static final String BASE = "https://api.data.gov.in";
    private final ObjectMapper json = new ObjectMapper();
    private final RestClient.Builder builder = RestClient.builder().baseUrl(BASE);
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

    @Test void handlesTheEmptyPostmanResponse() {
        expect(0).andRespond(withSuccess(page(0, 0, 0, "[]"), MediaType.APPLICATION_JSON));
        assertThat(client().records()).isEmpty();
        server.verify();
    }

    @Test void continuesAfterAServerLimitedPageAndRetriesTransientFailures() {
        expect(0).andRespond(withStatus(HttpStatus.BAD_GATEWAY));
        expect(0).andRespond(withSuccess(page(2, 0, 1, "[{\"avg_value\":\"31\"}]"), MediaType.APPLICATION_JSON));
        expect(1).andRespond(withSuccess(page(2, 1, 1, "[{\"avg_value\":\"45\"}]"), MediaType.APPLICATION_JSON));
        assertThat(client().records()).extracting(record -> record.path("avg_value").asText()).containsExactly("31", "45");
        server.verify();
    }

    @Test void rejectsIncompletePagesAndPermanentErrorsWithoutRetrying() {
        expect(0).andRespond(withSuccess(page(3, 0, 0, "[]"), MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> client().records()).hasMessageContaining("incomplete");
        server.verify();
        server.reset();
        expect(0).andRespond(withStatus(HttpStatus.FORBIDDEN).body("private provider response"));
        assertThatThrownBy(() -> client().records()).hasMessageNotContaining("fixture-key")
                .hasMessageNotContaining("private provider response");
        server.verify();
    }

    @Test void keepsOnlySourceValuesFromTheSameStationAndObservationTime() throws Exception {
        var location = new AirQualityReadings.Location("lucknow", "उत्तर प्रदेश", "लखनऊ",
                "Uttar Pradesh", List.of("Lucknow"), true);
        var input = List.of(
                reading("Uttar_Pradesh", "11-11-2026 10:00:00", "PM10", "\"50\"", "avg_value"),
                reading("Uttar_Pradesh", "12-11-2026 10:00:00", "PM2.5", "\"0\"", "pollutant_avg"),
                reading("Uttar_Pradesh", "12-11-2026 10:30:00", "PM10", "\"85.10\"", "avg_value"),
                reading("Uttar_Pradesh", "12-11-2026 10:30:00", "CO", "\"NA\"", "avg_value"),
                reading("Uttar_Pradesh", "12-11-2026 10:30:00", "SO2", "0", "avg_value"),
                reading("Uttar_Pradesh", "12-11-2026 10:30:00", "PM2.5", "40", "avg_value"),
                reading("Uttar_Pradesh", "12-11-2026 10:30:00", "PM2.5", "45", "avg_value"),
                reading("Delhi", "12-11-2026 10:30:00", "OZONE", "100", "avg_value"));
        var readings = CpcbAirQualitySource.decode(List.of(location), input, Instant.parse("2026-11-12T05:00:00Z"));
        assertThat(readings).singleElement().satisfies(city -> {
            assertThat(city.observedAt()).isEqualTo(Instant.parse("2026-11-12T05:00:00Z"));
            assertThat(city.stations()).singleElement().satisfies(station ->
                    assertThat(station.reportedAverages()).containsOnly(
                            entry("PM10", new BigDecimal("85.10")), entry("SO2", BigDecimal.ZERO)));
        });
    }

    private CpcbAirQualityClient client() {
        return new CpcbAirQualityClient(json, "fixture-key", builder.build());
    }

    private org.springframework.test.web.client.ResponseActions expect(int offset) {
        return server.expect(requestTo(startsWith(BASE + CpcbAirQualityClient.RESOURCE + "?")))
                .andExpect(queryParam("api-key", "fixture-key"))
                .andExpect(queryParam("format", "json"))
                .andExpect(queryParam("offset", Integer.toString(offset)))
                .andExpect(queryParam("limit", "500"));
    }

    private static String page(int total, int offset, int count, String records) {
        return """
                {"index_name":"%s","status":"ok","total":%d,"count":%d,"limit":"100","offset":"%d",
                 "records":%s}
                """.formatted(CpcbAirQualityClient.RESOURCE_ID, total, count, offset, records);
    }

    private JsonNode reading(String state, String date, String pollutant, String value, String valueField) throws Exception {
        return json.readTree("""
                {"country":"India","state":"%s","city":"Lucknow","station":"Fixture station",
                 "last_update":"%s","pollutant_id":"%s","%s":%s}
                """.formatted(state, date, pollutant, valueField, value));
    }
}
