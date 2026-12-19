package com.up24.news.publication;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** The publication contract contains editable content, never administrative credentials. */
public interface Publication {
    record AuthorProfile(@NotBlank @Size(max=100) String byline,
                         @NotBlank @Size(max=320) String bio,
                         @Pattern(regexp="/media/[a-f0-9]{64}\\.webp") String photo) {
        public AuthorProfile {
            if (byline != null) byline = byline.strip();
            if (bio != null) bio = bio.strip();
        }
    }
    record Settings(String tagline, boolean announcementEnabled, String announcement, String footerDescription,
                    boolean showRashifal, boolean showVideo, boolean showCricketScores, boolean showAirQuality, boolean showNewspaper,
                    List<String> homepageAirQualityCities, List<String> breakingHeadlines,
                    int breakingTickerLimit, int breakingExpiryHours,
                    String grievanceOfficerName, String grievanceEmail, List<AuthorProfile> authorProfiles,
                    long version, Instant updatedAt) {
        @JsonProperty("breakingTicker")
        public String breakingTicker() {
            return breakingHeadlines.isEmpty() ? "" : breakingHeadlines.getFirst();
        }

        public BreakingTicker ticker() {
            return new BreakingTicker(breakingTicker(), breakingHeadlines, version);
        }
    }
    record BreakingTicker(String text, List<String> headlines, long version) {}
    record BreakingExpiryChanged(int previousHours, int hours) {}
    record BreakingTickerInput(@Size(max=240) String text,
                               @Size(max=3) List<@NotBlank @Size(max=240) String> headlines,
                               @NotNull @PositiveOrZero Long version) {}
    record SettingsInput(@NotBlank @Size(max=160) String tagline, @NotNull Boolean announcementEnabled,
                         @NotNull @Size(max=400) String announcement, @NotNull @Size(max=600) String footerDescription,
                         @NotNull Boolean showRashifal, @NotNull Boolean showVideo,
                         @JsonInclude(JsonInclude.Include.NON_NULL) Boolean showCricketScores,
                         @JsonInclude(JsonInclude.Include.NON_NULL) Boolean showAirQuality,
                         @JsonInclude(JsonInclude.Include.NON_NULL) Boolean showNewspaper,
                         @JsonInclude(JsonInclude.Include.NON_NULL) @Size(max=2)
                         List<@NotBlank @Size(max=64) @Pattern(regexp="[a-z]+(?:-[a-z]+)*") String> homepageAirQualityCities,
                         @JsonInclude(JsonInclude.Include.NON_NULL) @Min(3) @Max(5) Integer breakingTickerLimit,
                         @JsonInclude(JsonInclude.Include.NON_NULL) @Min(1) @Max(72) Integer breakingExpiryHours,
                         @JsonInclude(JsonInclude.Include.NON_NULL) @Size(max=120) String grievanceOfficerName,
                         @JsonInclude(JsonInclude.Include.NON_NULL) @Email @Size(max=254) String grievanceEmail,
                         @JsonInclude(JsonInclude.Include.NON_NULL) @Size(max=100) List<@NotNull @Valid AuthorProfile> authorProfiles,
                         @NotNull @PositiveOrZero Long version) {}
    record Link(@NotBlank @Size(max=500) String href, @NotBlank @Size(max=100) String label) {}
    record Section(@NotBlank @Pattern(regexp="[a-z0-9]+(?:-[a-z0-9]+)*") @Size(max=80) String id,
                   @NotBlank @Size(max=250) String title,
                   @NotEmpty @Size(max=30) List<@NotBlank @Size(max=10000) String> paragraphs,
                   @Size(max=30) List<@NotBlank @Size(max=2000) String> points,
                   @Size(max=20) List<@NotNull @Valid Link> links) {}
    record Document(String path, String label, String title, String description, String intro,
                    List<Section> sections, long version, Instant updatedAt) {}
    record PageLink(String path, String label) {}
    record DocumentInput(@NotBlank @Size(max=100) String label, @NotBlank @Size(max=250) String title,
                         @NotBlank @Size(max=600) String description, @NotBlank @Size(max=1500) String intro,
                         @NotEmpty @Size(max=25) List<@NotNull @Valid Section> sections,
                         @NotNull @PositiveOrZero Long version) {}
    Settings settings();
    Settings saveSettings(SettingsInput input);
    BreakingTicker saveBreakingTicker(BreakingTickerInput input);
    List<Document> pages();
    List<PageLink> navigation();
    Optional<Document> page(String slug);
    Document savePage(String slug, DocumentInput input);
}
