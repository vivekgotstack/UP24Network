package com.up24.news.automation.internal;

import com.up24.news.article.ArticleReviewNotices;
import com.up24.news.horoscope.HoroscopeEdition;
import com.up24.news.horoscope.Horoscopes;
import com.up24.news.identity.Accounts;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.function.Supplier;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"up24.automation.scheduling-enabled=false", "up24.newsroom.admin-email=owner@automation.test", "up24.bootstrap.admin-email=",
        "up24.providers.astrologics.api-key=al_live_integration_placeholder", "up24.providers.cpcb.api-key=integration-only",
        "up24.public-site-url=https://news.example.test", "up24.providers.brevo.api-key=integration-only", "up24.providers.brevo.sender-email=mail@example.test"})
@AutoConfigureMockMvc
@Transactional
@Import(AutomationIntegrationTest.TestBeans.class)
class AutomationIntegrationTest {
    private static final Instant NOW = Instant.parse("2040-01-01T19:00:00Z");
    private static final LocalDate DAY = LocalDate.of(2040, 1, 2);
    @Autowired AutomationService service;
    @Autowired Horoscopes horoscopes;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired Accounts accounts;
    @Autowired ControlledSource source;
    @Autowired AirQualityReadings airQuality;
    @Autowired ArticleReviewNotices reviewNotices;
    private String admin;
    private String subscriber;

    @TestConfiguration static class TestBeans {
        @Bean @Primary Clock fixedClock() { return Clock.fixed(NOW, ZoneOffset.UTC); }
        @Bean ControlledSource controlledSource() { return new ControlledSource(); }
    }
    static class ControlledSource implements AutomationSource {
        Supplier<Prepared> fetch = () -> () -> 1;
        @Override public String key() { return "test-source"; }
        @Override public Status status() { return new Status(true, "Test fixture"); }
        @Override public Prepared prepare() { return fetch.get(); }
    }

    @BeforeEach void prepare() {
        admin = "owner@automation.test";
        subscriber = "reader-" + UUID.randomUUID() + "@example.test";
        accounts.create(admin, "Test Admin", "test-password-long-enough", Accounts.Role.ADMIN);
        accounts.create(subscriber, "Test Reader", "test-password-long-enough", Accounts.Role.SUBSCRIBER);
        jdbc.update("INSERT INTO automation_job(job_key,name,interval_minutes) VALUES ('test-source','Test source',15)");
        source.fetch = () -> () -> 1;
    }

    @AfterEach void cleanFixtures() {
        jdbc.update("DELETE FROM horoscope_edition WHERE edition_date IN (?, ?)", DAY, DAY.minusDays(1));
        jdbc.update("DELETE FROM automation_job WHERE job_key='test-source'");
        jdbc.update("DELETE FROM identity_account WHERE email IN (?, ?)", admin, subscriber);
    }

    private org.springframework.test.web.servlet.request.RequestPostProcessor verified() {
        return com.up24.news.support.VerifiedLogin.verified(accounts.find(admin).orElseThrow(),jdbc,NOW);
    }
    private HoroscopeEdition edition(LocalDate day) {
        return new HoroscopeEdition(day, NOW, HoroscopeEdition.SIGN_IDS.stream()
                .map(id -> new HoroscopeEdition.Reading(id, "राशि", "आज का परीक्षण पाठ।", "1", "नीला")).toList());
    }

    @Test void airQualityKeepsNewerReadingsAndObeysTheAdminSchedule() throws Exception {
        saveStation("lucknow", NOW, 174);
        saveStation("noida", NOW.minusSeconds(90000), 250);
        saveStation("delhi", NOW.minusSeconds(12600), 202);
        saveStation("lucknow", NOW.minusSeconds(60), 192);
        assertThat(airQuality.locations().stream().map(AirQualityReadings.Location::state).distinct()).hasSize(36);
        mvc.perform(get("/api/air-quality")).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(patch("/api/admin/automations/aqi").with(user(admin)).with(verified()).with(csrf()).contentType("application/json")
                .content("{\"enabled\":true,\"intervalMinutes\":15}")).andExpect(status().isBadRequest());
        mvc.perform(patch("/api/admin/automations/aqi").with(user(admin)).with(verified()).with(csrf()).contentType("application/json")
                .content("{\"enabled\":true,\"intervalMinutes\":60}")).andExpect(status().isOk());
        mvc.perform(get("/api/air-quality")).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(44))
                .andExpect(jsonPath("$[0].aqi").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$[0].stations[0].reportedAverages.PM10").value(174))
                .andExpect(jsonPath("$[1].stations.length()").value(0))
                .andExpect(jsonPath("$[2].stale").value(true))
                .andExpect(jsonPath("$[0].provider").doesNotExist());
    }

    private void saveStation(String key, Instant time, int value) {
        var station = new AirQualityReadings.Station("Fixture station", time,
                java.util.Map.of("PM10", java.math.BigDecimal.valueOf(value)));
        airQuality.save(java.util.List.of(new AirQualityReadings.Snapshot(key, time, java.util.List.of(station))));
    }

    @Test void onlyAdminWithCsrfCanChangeVisibilityAndPublicDataContainsNoProviderDetails() throws Exception {
        horoscopes.save(edition(DAY), "internal-provider", "internal-request", "internal-engine");
        mvc.perform(get("/api/horoscope/today")).andExpect(status().isNoContent());
        String settings = "{\"enabled\":true,\"intervalMinutes\":1440}";
        mvc.perform(patch("/api/admin/automations/rashifal").with(user(admin)).with(verified()).contentType("application/json").content(settings))
                .andExpect(status().isForbidden());
        mvc.perform(patch("/api/admin/automations/rashifal").with(user(subscriber)).with(csrf()).contentType("application/json").content(settings))
                .andExpect(status().isForbidden());
        mvc.perform(patch("/api/admin/automations/rashifal").with(user(admin)).with(verified()).with(csrf()).contentType("application/json").content(settings))
                .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(true));
        mvc.perform(get("/api/horoscope/today")).andExpect(status().isOk()).andExpect(jsonPath("$.date").value("2040-01-02"))
                .andExpect(jsonPath("$.signs.length()").value(12)).andExpect(jsonPath("$.provider").doesNotExist())
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("internal-"))));
        mvc.perform(patch("/api/admin/automations/rashifal").with(user(admin)).with(verified()).with(csrf()).contentType("application/json")
                .content("{\"enabled\":false,\"intervalMinutes\":1440}")).andExpect(status().isOk());
        mvc.perform(get("/api/horoscope/today")).andExpect(status().isNoContent());
        assertThat(horoscopes.hasEdition(DAY)).isTrue();
    }

    @Test void neverDisplaysYesterdaysEditionAsToday() throws Exception {
        jdbc.update("INSERT INTO horoscope_edition(edition_date,content,provider,provider_request_id,engine_version) VALUES (?,'{}','test','test','test')", DAY.minusDays(1));
        horoscopes.setVisible(true);
        mvc.perform(get("/api/horoscope/today")).andExpect(status().isNoContent());
        assertThatThrownBy(() -> horoscopes.save(edition(DAY.minusDays(1)), "test", "test", "test")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test void adminCanTurnAutomaticYoutubeImportsOnAndOff() throws Exception {
        for (boolean enabled : new boolean[]{true, false}) {
            mvc.perform(patch("/api/admin/automations/youtube").with(user(admin)).with(verified()).with(csrf())
                            .contentType("application/json")
                            .content("{\"enabled\":%s,\"intervalMinutes\":15}".formatted(enabled)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(enabled));
        }
    }

    @Test void pausingAScheduledSourcePreventsPublicationButAllowsAnExplicitRun() {
        jdbc.update("UPDATE automation_job SET enabled=FALSE");
        service.update("test-source", true, 15);
        source.fetch = () -> {
            service.update("test-source", false, 15);
            return () -> { throw new AssertionError("Paused scheduled jobs must not publish"); };
        };

        service.runDue();

        var paused = service.list().stream().filter(job -> job.key().equals("test-source")).findFirst().orElseThrow();
        assertThat(paused.enabled()).isFalse();
        assertThat(paused.running()).isFalse();
        assertThat(paused.lastResult()).contains("paused before publication");

        source.fetch = () -> () -> 1;
        assertThat(service.run("test-source").failureCount()).isZero();
    }

    @Test void aCachedEditionAvoidsAnotherProviderCallAndSchedulesAtMidnightIst() {
        horoscopes.save(edition(DAY), "test", "test", "test");
        var job = service.run("rashifal"); // No network request: the day is already stored.
        assertThat(job.failureCount()).isZero();
        assertThat(job.nextRunAt()).isEqualTo(Instant.parse("2040-01-02T18:35:00Z"));
    }

    @Test void groupsEligibleReviewNoticesOncePerContributorAfterSixPmIndiaTime() {
        UUID contributor = UUID.randomUUID();
        UUID futureContributor = UUID.randomUUID();
        seedReview(contributor, DAY);
        seedReview(contributor, DAY);
        seedReview(futureContributor, DAY.plusDays(1));
        Instant evening = Instant.parse("2040-01-02T12:30:00Z");
        var early = new DailyReviewNoticeSource(reviewNotices, Clock.fixed(evening.minusSeconds(1), ZoneOffset.UTC));
        var due = new DailyReviewNoticeSource(reviewNotices, Clock.fixed(evening, ZoneOffset.UTC));
        assertThat(early.nextRun(evening.minusSeconds(1), 10)).isEqualTo(evening);
        assertThat(early.prepare().publish()).isZero();
        assertThat(due.prepare().publish()).isEqualTo(1);
        assertThat(due.prepare().publish()).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM article_review_notice WHERE notice_day=? AND submitter_id IN (?,?)",
                Integer.class, DAY, contributor, futureContributor)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM background_job WHERE dedup_key=? AND lane='MAIL'",
                Integer.class, "review-reminder:" + contributor + ":" + DAY)).isEqualTo(1);
    }

    private void seedReview(UUID contributor, LocalDate day) {
        UUID article = UUID.randomUUID();
        jdbc.update("INSERT INTO article_record(id,slug,title,summary,category,author) VALUES (?,?,'Article','Summary','News','Editor')",
                article, "notice-fixture-" + article);
        jdbc.update("""
                INSERT INTO article_review_request(id,article_id,article_version,kind,title,submitter_id,submitted_by,
                    proposed_input,change_summary,verification_notes,review_day)
                VALUES (?,?,0,'PUBLISH','Article',?,'Contributor','{}','New report prepared for review.',
                    'Editorial sources and publication rights verified locally.',?)
                """, UUID.randomUUID(), article, contributor, day);
    }

    @Test @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void aFailedBatchRollsBackAllContentAndSchedulesARetry() {
        source.fetch = () -> () -> {
            horoscopes.save(edition(DAY), "test", "test", "test");
            throw new IllegalStateException("Simulated second-item failure");
        };
        var job = service.run("test-source");
        assertThat(horoscopes.hasEdition(DAY)).isFalse();
        assertThat(job.running()).isFalse();
        assertThat(job.failureCount()).isEqualTo(1);
        assertThat(job.lastResult()).contains("Existing content kept");
    }

    @Test @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void aWorkerThatLosesItsLeaseCannotPublishOrOverwriteTheNewWorker() {
        source.fetch = () -> {
            jdbc.update("UPDATE automation_job SET lease_token=?,last_result='New worker owns this run' WHERE job_key='test-source'", UUID.randomUUID());
            return () -> { horoscopes.save(edition(DAY), "test", "test", "test"); return 12; };
        };
        var job = service.run("test-source");
        assertThat(horoscopes.hasEdition(DAY)).isFalse();
        assertThat(job.lastResult()).isEqualTo("New worker owns this run");
    }

    @Test void unsupportedProviderIsAbsentFromAutomation() throws Exception {
        mvc.perform(patch("/api/admin/automations/health").with(user(admin)).with(verified()).with(csrf()).contentType("application/json")
                .content("{\"enabled\":true,\"intervalMinutes\":1440}")).andExpect(status().isNotFound());
    }
}
