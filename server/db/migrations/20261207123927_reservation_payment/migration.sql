ALTER TABLE "reservations" ADD COLUMN "completedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "paymentAmount" bigint;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "paymentMethod" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_payment_with_completion" CHECK (("completedAt" is null and "paymentAmount" is null and "paymentMethod" is null) or ("completedAt" is not null and "paymentAmount" is not null and "paymentMethod" is not null));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_completed_or_cancelled" CHECK ("completedAt" is null or "cancelledAt" is null);--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_payment_amount_range" CHECK ("paymentAmount" between 0 and 9007199254740991);--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_payment_method" CHECK ("paymentMethod" in ('cash', 'card', 'transfer'));