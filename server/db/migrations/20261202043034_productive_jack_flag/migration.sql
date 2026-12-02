CREATE TABLE "theme_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1,
	"accent" text NOT NULL,
	"base" text NOT NULL,
	CONSTRAINT "theme_settings_single_row" CHECK ("id" = 1)
);
