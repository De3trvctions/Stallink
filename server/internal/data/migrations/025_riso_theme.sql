-- Allow the 4th platform theme 'riso' alongside classic, exhibition, and shop.
ALTER TABLE platform_appearance DROP CONSTRAINT IF EXISTS platform_appearance_theme_check;
ALTER TABLE platform_appearance
    ADD CONSTRAINT platform_appearance_theme_check
    CHECK (theme IN ('classic', 'exhibition', 'shop', 'riso'));
