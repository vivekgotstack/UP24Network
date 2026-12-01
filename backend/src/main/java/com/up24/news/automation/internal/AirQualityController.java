package com.up24.news.automation.internal;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.util.List;

@RestController
class AirQualityController {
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
}
