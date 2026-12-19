package com.up24.news.publication.internal;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.up24.news.publication.Publication.*;
import com.up24.news.publication.PublicationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
class JdbcPublicationRepository implements PublicationRepository {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    JdbcPublicationRepository(JdbcTemplate jdbc, ObjectMapper json) { this.jdbc=jdbc; this.json=json; }

    private String content(Object input) {
        ObjectNode value=json.valueToTree(input);
        value.remove("version");
        return value.toString();
    }
    private Document document(ResultSet row, int index) throws SQLException {
        try {
            var input=json.readValue(row.getString("content"),DocumentInput.class);
            return new Document("/"+row.getString("slug"),input.label(),input.title(),input.description(),input.intro(),
                    input.sections(),row.getLong("version"),row.getTimestamp("updated_at").toInstant());
        } catch (JsonProcessingException exception) { throw new SQLException("Invalid stored publication document",exception); }
    }
    @Override public Settings settings() {
        return jdbc.queryForObject("""
                SELECT content - 'breakingTicker' - 'breakingHeadlines' AS content,
                       COALESCE(content->>'breakingTicker','') AS legacy_ticker,
                       content->>'breakingHeadlines' AS breaking_headlines,
                       version,updated_at FROM publication_settings WHERE id=1
                """, (row,index) -> {
            try {
                var input=json.readValue(row.getString("content"),SettingsInput.class);
                String storedHeadlines = row.getString("breaking_headlines");
                String legacyText = row.getString("legacy_ticker").strip();
                List<String> headlines = storedHeadlines == null
                        ? (legacyText.isEmpty() ? List.of() : List.of(legacyText))
                        : json.readerForListOf(String.class).readValue(storedHeadlines);
                return new Settings(input.tagline(),input.announcementEnabled(),input.announcement(),input.footerDescription(),
                        input.showRashifal(),input.showVideo(),!Boolean.FALSE.equals(input.showCricketScores()),
                        !Boolean.FALSE.equals(input.showAirQuality()), Boolean.TRUE.equals(input.showNewspaper()),
                        input.homepageAirQualityCities() == null ? List.of() : input.homepageAirQualityCities(),
                        headlines, input.breakingTickerLimit() == null ? 5 : input.breakingTickerLimit(),
                        input.breakingExpiryHours() == null ? 24 : input.breakingExpiryHours(),
                        input.grievanceOfficerName(),input.grievanceEmail(),
                        input.authorProfiles() == null ? List.of() : input.authorProfiles(),
                        row.getLong("version"),row.getTimestamp("updated_at").toInstant());
            } catch (JsonProcessingException exception) { throw new SQLException("Invalid stored publication settings",exception); }
        });
    }
    @Override public Optional<Document> page(String slug) {
        return jdbc.query("SELECT slug,content,version,updated_at FROM publication_page WHERE slug=?",this::document,slug).stream().findFirst();
    }
    @Override public List<Document> pages() {
        return jdbc.query("SELECT slug,content,version,updated_at FROM publication_page ORDER BY position,slug",this::document);
    }
    @Override public List<PageLink> navigation() {
        return jdbc.query("SELECT slug,content->>'label' AS label FROM publication_page ORDER BY position,slug",
                (row,index) -> new PageLink("/"+row.getString("slug"),row.getString("label")));
    }
    @Override public boolean updateSettings(SettingsInput input, Instant now) {
        if (input.authorProfiles() != null) {
            // Hold the photos until the settings reference is visible to media deletion.
            var photos = input.authorProfiles().stream().map(AuthorProfile::photo)
                    .filter(java.util.Objects::nonNull).distinct().sorted().toList();
            for (var photo : photos) {
                if (jdbc.queryForList("SELECT id FROM media_asset WHERE id=? FOR KEY SHARE",
                        String.class, photo.substring(7, 71)).isEmpty())
                    throw new PublicationException(PublicationException.Reason.INVALID_INPUT,
                            "An author photograph is no longer available. Upload it again or remove it.");
            }
        }
        return jdbc.update("UPDATE publication_settings SET content=content || ?::jsonb,version=version+1,updated_at=? WHERE id=1 AND version=?",
                content(input),Timestamp.from(now),input.version())==1;
    }
    @Override public boolean updateBreakingTicker(List<String> headlines, long version, Instant now) {
        return jdbc.update("""
                UPDATE publication_settings SET content=jsonb_set(content - 'breakingTicker', '{breakingHeadlines}', CAST(? AS jsonb)),
                    version=version+1,updated_at=? WHERE id=1 AND version=?
                """, json.valueToTree(headlines).toString(), Timestamp.from(now), version)==1;
    }
    @Override public boolean updatePage(String slug, DocumentInput input, Instant now) {
        return jdbc.update("UPDATE publication_page SET content=?::jsonb,version=version+1,updated_at=? WHERE slug=? AND version=?",
                content(input),Timestamp.from(now),slug,input.version())==1;
    }
    @Override public void seedSettings(SettingsInput input, Instant now) {
        jdbc.update("INSERT INTO publication_settings(id,content,updated_at) VALUES (1,?::jsonb,?) ON CONFLICT(id) DO NOTHING",content(input),Timestamp.from(now));
    }
    @Override public void seedPage(String slug, DocumentInput input, Instant now) {
        jdbc.update("""
                INSERT INTO publication_page(slug,content,updated_at,position)
                VALUES (?,?::jsonb,?,(SELECT count(*) FROM publication_page))
                ON CONFLICT(slug) DO UPDATE SET content=EXCLUDED.content,updated_at=EXCLUDED.updated_at
                WHERE publication_page.version=0 AND publication_page.content IS DISTINCT FROM EXCLUDED.content
                """, slug, content(input), Timestamp.from(now));
    }
}
