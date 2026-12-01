CREATE TABLE article_edition_lead (
    scope VARCHAR(100) PRIMARY KEY,
    article_id UUID NOT NULL REFERENCES article_record(id) ON DELETE CASCADE,
    edition_day DATE NOT NULL
);

CREATE INDEX article_edition_lead_article_idx ON article_edition_lead(article_id);
