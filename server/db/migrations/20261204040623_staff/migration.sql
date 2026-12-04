CREATE TABLE "staff" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "staff_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL UNIQUE,
	"active" boolean DEFAULT true NOT NULL,
	"isDefault" boolean DEFAULT false NOT NULL,
	CONSTRAINT "staff_name_not_blank" CHECK (btrim("name") <> ''),
	CONSTRAINT "staff_default_active" CHECK (not "isDefault" or "active")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "staff_single_default" ON "staff" ("isDefault") WHERE "isDefault";