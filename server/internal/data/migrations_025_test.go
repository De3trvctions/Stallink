package data

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

const (
	migration025File         = "migrations/025_riso_theme.sql"
	migration025DownFile     = "migrations/down/025_riso_theme.down.sql"
	migration025ExpectedName = "riso_theme"
)

func TestLoadMigrationsIncludes025RisoTheme(t *testing.T) {
	t.Parallel()
	migrations, err := loadMigrations()
	if err != nil {
		t.Fatalf("loadMigrations failed: %v", err)
	}
	var found *migration
	for i := range migrations {
		if migrations[i].version == 25 {
			found = &migrations[i]
		}
	}
	if found == nil {
		t.Fatal("expected migration 025 to be loaded")
	}
	if found.name != migration025ExpectedName {
		t.Fatalf("unexpected 025 name: %s", found.name)
	}
	sql := string(found.sql)
	for _, want := range []string{"platform_appearance_theme_check", "'riso'"} {
		if !strings.Contains(sql, want) {
			t.Fatalf("025 sql missing %q", want)
		}
	}
}

func TestMigration025HasNoUpdateOrConcurrently(t *testing.T) {
	t.Parallel()
	raw, err := migrationFiles.ReadFile(migration025File)
	if err != nil {
		t.Fatalf("read 025: %v", err)
	}
	stripped := stripSQLComments(string(raw))
	if regexp.MustCompile(`(?i)\bupdate\b`).MatchString(stripped) {
		t.Fatal("025 must not contain any UPDATE statement")
	}
	if strings.Contains(strings.ToUpper(stripped), "CONCURRENTLY") {
		t.Fatal("025 runs inside a transaction and must not use CONCURRENTLY")
	}
}

func TestMigration025DownRestoresCheckAndDeletesVersion(t *testing.T) {
	t.Parallel()
	raw, err := os.ReadFile(migration025DownFile)
	if err != nil {
		t.Fatalf("read 025 rollback: %v", err)
	}
	down := stripSQLComments(string(raw))
	for _, want := range []string{
		"UPDATE platform_appearance SET theme = 'classic' WHERE theme = 'riso'",
		"DROP CONSTRAINT IF EXISTS platform_appearance_theme_check",
		"CHECK (theme IN ('classic', 'exhibition', 'shop'))",
		"DELETE FROM schema_migrations WHERE version = 25",
	} {
		if !strings.Contains(down, want) {
			t.Fatalf("025 rollback missing %q", want)
		}
	}
}
