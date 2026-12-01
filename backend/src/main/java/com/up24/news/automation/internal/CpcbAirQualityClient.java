package com.up24.news.automation.internal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.io.IOException;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

final class CpcbAirQualityClient {
    static final String RESOURCE_ID = "3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69";
    static final String RESOURCE = "/resource/" + RESOURCE_ID;
    private static final int PAGE_SIZE = 500;
    private static final int MAX_PAGES = 20;
    private static final int MAX_BODY_BYTES = 1_000_000;
    private static final int ATTEMPTS = 3;
    private static final Duration REFRESH_LIMIT = Duration.ofSeconds(90);
    private final RestClient http;
    private final ObjectMapper json;
    private final String apiKey;

    CpcbAirQualityClient(ObjectMapper json, String apiKey) {
        this(json, apiKey, httpClient());
    }

    CpcbAirQualityClient(ObjectMapper json, String apiKey, RestClient http) {
        this.json = json;
        this.apiKey = apiKey;
        this.http = http;
    }

    private static RestClient httpClient() {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(4))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build());
        factory.setReadTimeout(Duration.ofSeconds(7));
        // This provider requires a secret in the query string. Avoid URL telemetry and redirects.
        return RestClient.builder().baseUrl("https://api.data.gov.in").requestFactory(factory).build();
    }

    private record Page(List<JsonNode> records, int total) {}

    List<JsonNode> records() {
        // A single sweep covers the catalogue and avoids dozens of per-city requests per run.
        long deadline = System.nanoTime() + REFRESH_LIMIT.toNanos();
        var rows = new ArrayList<JsonNode>();
        Integer total = null;
        for (int page = 0; page < MAX_PAGES; page++) {
            var next = parsePage(requestWithRetry(rows.size(), deadline), rows.size());
            if (total != null && total != next.total()) throw invalidPage();
            total = next.total();
            rows.addAll(next.records());
            if (rows.size() == total) return rows;
        }
        throw new IllegalStateException("CPCB pagination limit reached.");
    }

    private JsonNode requestWithRetry(int offset, long deadline) {
        for (int attempt = 1; attempt <= ATTEMPTS; attempt++) {
            if (System.nanoTime() >= deadline) throw new IllegalStateException("CPCB refresh deadline reached.");
            long waitMillis = 250L * attempt;
            try {
                return request(offset);
            } catch (RestClientResponseException failure) {
                int status = failure.getStatusCode().value();
                if (attempt == ATTEMPTS || (status != 408 && status != 429 && (status < 500 || status > 599))) {
                    throw failure;
                }
                if (status == 429) {
                    String retryAfter = failure.getResponseHeaders().getFirst(HttpHeaders.RETRY_AFTER);
                    if (retryAfter != null && !retryAfter.matches("[0-2]")) throw failure;
                    waitMillis = retryAfter == null ? 1000L : Math.max(waitMillis, 1000L * Integer.parseInt(retryAfter));
                }
            } catch (ResourceAccessException failure) {
                if (attempt == ATTEMPTS) throw new IllegalStateException("CPCB request timed out or failed to connect.");
            }
            try {
                Thread.sleep(waitMillis);
            } catch (InterruptedException failure) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("CPCB refresh interrupted.");
            }
        }
        throw new IllegalStateException("CPCB request failed.");
    }

    private JsonNode request(int offset) {
        return http.get().uri(builder -> builder.path(RESOURCE)
                        .queryParam("api-key", "{apiKey}")
                        .queryParam("format", "json")
                        .queryParam("limit", PAGE_SIZE)
                        .queryParam("offset", offset)
                        .build(apiKey))
                .accept(MediaType.APPLICATION_JSON)
                .exchange((request, response) -> {
                    var status = response.getStatusCode();
                    if (!status.is2xxSuccessful()) {
                        var headers = new HttpHeaders();
                        String retry = response.getHeaders().getFirst(HttpHeaders.RETRY_AFTER);
                        if (retry != null) headers.set(HttpHeaders.RETRY_AFTER, retry);
                        throw new RestClientResponseException("CPCB returned an HTTP error.", status, "", headers, null, null);
                    }
                    byte[] body = response.getBody().readNBytes(MAX_BODY_BYTES + 1);
                    if (body.length > MAX_BODY_BYTES) throw invalidPage();
                    try {
                        return json.readTree(body);
                    } catch (IOException failure) {
                        throw invalidPage();
                    }
                });
    }

    private static Page parsePage(JsonNode response, int expectedOffset) {
        if (response == null || !"ok".equalsIgnoreCase(response.path("status").asText())
                || !RESOURCE_ID.equals(response.path("index_name").asText())) {
            throw invalidPage();
        }
        var records = response.path("records");
        int total = integer(response.path("total"));
        int offset = integer(response.path("offset"));
        int count = integer(response.path("count"));
        if (!records.isArray() || offset != expectedOffset || count != records.size()
                || count > PAGE_SIZE || total > PAGE_SIZE * MAX_PAGES || offset + count > total
                || (count == 0 && offset < total)) throw invalidPage();
        var rows = new ArrayList<JsonNode>(count);
        records.forEach(rows::add);
        return new Page(rows, total);
    }

    private static int integer(JsonNode field) {
        String value = field.asText();
        if (!value.matches("[0-9]{1,6}")) throw invalidPage();
        return Integer.parseInt(value);
    }

    private static IllegalStateException invalidPage() {
        return new IllegalStateException("CPCB returned an incomplete or invalid page.");
    }
}
