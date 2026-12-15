ALTER TABLE publication_correspondence
    DROP CONSTRAINT publication_correspondence_topic_check,
    ADD CONSTRAINT publication_correspondence_topic_check
        CHECK (topic IN ('GENERAL', 'TIP', 'CORRECTION', 'COMPLAINT', 'PRIVACY', 'ADVERTISING', 'ACCOUNT_DELETION'));
