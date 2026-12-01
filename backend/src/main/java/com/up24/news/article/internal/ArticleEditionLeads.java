package com.up24.news.article.internal;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin/articles")
@PreAuthorize("@access.hasAny('ADMIN')")
class ArticleEditionLeads {
    static final String HOME = "@home";
    static final String EDITION_DAY = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date";
    static final String ELIGIBLE_CATEGORY = ArticleStore.WRITTEN_REPORTS + " AND category <> 'Rashifal'";
    enum Placement { HOME, SECTION }
    record Lead(String scope, UUID articleId) {}
    record Change(@NotNull Placement placement, @NotNull Boolean selected, @NotNull @PositiveOrZero Long version) {}
    private record Candidate(String category, long version) {}

    private final JdbcTemplate jdbc;

    ArticleEditionLeads(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/leads")
    List<Lead> current() {
        return jdbc.query("""
                SELECT scope, article_id FROM article_edition_lead
                  JOIN article_record ON id = article_id
                 WHERE edition_day = %s AND status = 'PUBLISHED' AND published_at <= CURRENT_TIMESTAMP
                   AND %s AND (scope = ? OR scope = category)
                """.formatted(EDITION_DAY, ELIGIBLE_CATEGORY),
                (row, index) -> new Lead(row.getString("scope"), row.getObject("article_id", UUID.class)), HOME);
    }

    @PutMapping("/{id}/lead")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void change(@PathVariable UUID id, @Valid @RequestBody Change input) {
        Candidate article = jdbc.query("""
                SELECT category, version FROM article_record WHERE id = ? AND status = 'PUBLISHED'
                  AND published_at <= CURRENT_TIMESTAMP AND %s FOR UPDATE
                """.formatted(ELIGIBLE_CATEGORY),
                (row, index) -> new Candidate(row.getString("category"), row.getLong("version")), id)
                .stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "Choose a published report."));
        if (article.version() != input.version()) throw new ArticleConflictException();
        String scope = input.placement() == Placement.HOME ? HOME : article.category();
        if (input.selected()) {
            jdbc.update("""
                    INSERT INTO article_edition_lead(scope, article_id, edition_day) VALUES (?, ?, %s)
                    ON CONFLICT(scope) DO UPDATE SET article_id = EXCLUDED.article_id, edition_day = EXCLUDED.edition_day
                    """.formatted(EDITION_DAY), scope, id);
        } else {
            jdbc.update("DELETE FROM article_edition_lead WHERE scope = ? AND article_id = ?", scope, id);
        }
    }
}
