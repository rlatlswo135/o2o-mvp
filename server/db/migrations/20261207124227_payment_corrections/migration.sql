CREATE TABLE "payment_corrections" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payment_corrections_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"reservationId" integer NOT NULL,
	"correctedAt" timestamp with time zone NOT NULL,
	"delta" bigint NOT NULL,
	"reason" text NOT NULL,
	"amountAfter" bigint NOT NULL,
	CONSTRAINT "payment_corrections_delta_range" CHECK ("delta" <> 0 and "delta" between -9007199254740991 and 9007199254740991),
	CONSTRAINT "payment_corrections_amount_after_range" CHECK ("amountAfter" between 0 and 9007199254740991),
	CONSTRAINT "payment_corrections_reason_not_blank" CHECK (btrim("reason") <> '')
);
--> statement-breakpoint
CREATE INDEX "payment_corrections_reservation_id_idx" ON "payment_corrections" ("reservationId","id");--> statement-breakpoint
ALTER TABLE "payment_corrections" ADD CONSTRAINT "payment_corrections_reservationId_reservations_id_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations"("id") ON DELETE CASCADE;