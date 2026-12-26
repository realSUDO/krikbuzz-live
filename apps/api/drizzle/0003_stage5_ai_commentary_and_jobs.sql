CREATE TABLE "ai_commentary" (
	"id" text PRIMARY KEY NOT NULL,
	"delivery_id" text NOT NULL,
	"match_id" text NOT NULL,
	"seq" integer NOT NULL,
	"line" text NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_ai_commentary_seq" CHECK ("ai_commentary"."seq" > 0),
	CONSTRAINT "chk_ai_commentary_line_non_empty" CHECK (char_length(trim("ai_commentary"."line")) > 0)
);
--> statement-breakpoint
CREATE TABLE "ai_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"user_id" text,
	"kind" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"payload" jsonb NOT NULL,
	"model" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"cached_input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"error_message" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "chk_ai_jobs_kind" CHECK ("ai_jobs"."kind" IN ('commentary_batch', 'ask', 'moderation', 'innings_summary')),
	CONSTRAINT "chk_ai_jobs_status" CHECK ("ai_jobs"."status" IN ('queued', 'running', 'completed', 'failed')),
	CONSTRAINT "chk_ai_jobs_attempts" CHECK ("ai_jobs"."attempts" >= 0),
	CONSTRAINT "chk_ai_jobs_input_tokens" CHECK ("ai_jobs"."input_tokens" >= 0),
	CONSTRAINT "chk_ai_jobs_cached_input_tokens" CHECK ("ai_jobs"."cached_input_tokens" >= 0),
	CONSTRAINT "chk_ai_jobs_output_tokens" CHECK ("ai_jobs"."output_tokens" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ai_commentary" ADD CONSTRAINT "ai_commentary_delivery_id_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_commentary" ADD CONSTRAINT "ai_commentary_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_ai_commentary_delivery" ON "ai_commentary" USING btree ("delivery_id");--> statement-breakpoint
CREATE INDEX "idx_ai_commentary_match_seq" ON "ai_commentary" USING btree ("match_id","seq");--> statement-breakpoint
CREATE INDEX "idx_ai_jobs_match_status" ON "ai_jobs" USING btree ("match_id","status");--> statement-breakpoint
CREATE INDEX "idx_ai_jobs_match_kind" ON "ai_jobs" USING btree ("match_id","kind");