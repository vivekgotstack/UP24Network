ALTER TABLE article_record
    ADD COLUMN gallery jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD CONSTRAINT article_gallery_shape CHECK (
        jsonb_typeof(gallery) = 'array' AND jsonb_array_length(gallery) <= 12
    );
