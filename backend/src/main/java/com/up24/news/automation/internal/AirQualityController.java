package com.up24.news.automation.internal;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.util.List;

@RestController
class AirQualityController {
    record LocationOption(String key, String name) {}
    private final AirQualityReadings readings;
    private final Clock clock;

    AirQualityController(AirQualityReadings readings, Clock clock) {
        this.readings = readings;
        this.clock = clock;
    }

    @GetMapping("/api/air-quality")
    List<AirQualityReadings.City> latest() {
        return readings.latest(clock.instant());
    }

    @GetMapping("/api/admin/automations/aqi/locations")
    @PreAuthorize("@access.hasAny('ADMIN')")
    List<LocationOption> locations() {
        return readings.locations().stream()
                .map(location -> new LocationOption(location.key(), location.sourceCities().getFirst()))
                .sorted(java.util.Comparator.comparing(LocationOption::name))
                .toList();
    }
}
