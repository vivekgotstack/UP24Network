-- Old and imported reports use their publication time. Marking a report later
-- starts a fresh window without changing its position in the news feed.
ALTER TABLE article_record ADD COLUMN breaking_since TIMESTAMPTZ;
CREATE INDEX article_breaking_since_idx
    ON article_record (COALESCE(breaking_since, published_at)) WHERE breaking;
