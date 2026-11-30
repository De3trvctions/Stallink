UPDATE platform_appearance SET theme = 'classic' WHERE theme = 'riso';
ALTER TABLE platform_appearance DROP CONSTRAINT IF EXISTS platform_appearance_theme_check;
ALTER TABLE platform_appearance
    ADD CONSTRAINT platform_appearance_theme_check
    CHECK (theme IN ('classic', 'exhibition', 'shop'));
DELETE FROM schema_migrations WHERE version = 25;
