ALTER TABLE identity_workflow
    ADD COLUMN require_editorial_context BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN require_english_translation BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN require_topic_tags BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN require_media_credit BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE identity_workflow AS workflow
SET require_editorial_context = TRUE, require_topic_tags = TRUE, require_media_credit = TRUE
FROM identity_account AS account
WHERE workflow.account_id = account.id AND account.role = 'REPORTER';
