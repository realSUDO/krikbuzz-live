CREATE TABLE "deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"innings_id" text NOT NULL,
	"seq" integer NOT NULL,
	"innings_number" integer NOT NULL,
	"over_number" integer NOT NULL,
	"ball_in_over" integer NOT NULL,
	"is_legal" boolean NOT NULL,
	"batter_runs" integer DEFAULT 0 NOT NULL,
	"extra_type" text DEFAULT 'none' NOT NULL,
	"extra_runs" integer DEFAULT 0 NOT NULL,
	"total_runs" integer DEFAULT 0 NOT NULL,
	"is_wicket" boolean DEFAULT false NOT NULL,
	"wicket_type" text,
	"display_label" text NOT NULL,
	"snapshot_runs" integer NOT NULL,
	"snapshot_wickets" integer NOT NULL,
	"snapshot_legal_balls" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "innings" (
	"id" text PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"number" integer NOT NULL,
	"batting_team_code" text NOT NULL,
	"bowling_team_code" text NOT NULL,
	"total_runs" integer DEFAULT 0 NOT NULL,
	"wickets" integer DEFAULT 0 NOT NULL,
	"legal_balls" integer DEFAULT 0 NOT NULL,
	"extras_wide" integer DEFAULT 0 NOT NULL,
	"extras_no_ball" integer DEFAULT 0 NOT NULL,
	"extras_bye" integer DEFAULT 0 NOT NULL,
	"extras_leg_bye" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"summary_highlights" jsonb
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"team_a_name" text NOT NULL,
	"team_a_code" text NOT NULL,
	"team_b_name" text NOT NULL,
	"team_b_code" text NOT NULL,
	"format" text DEFAULT 'T20' NOT NULL,
	"max_overs" integer DEFAULT 20 NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"current_innings" integer DEFAULT 1 NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	"target" integer,
	"result_summary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "simulation_controls" (
	"match_id" text PRIMARY KEY NOT NULL,
	"mode" text DEFAULT 'MANUAL' NOT NULL,
	"is_running" boolean DEFAULT false NOT NULL,
	"interval_ms" integer DEFAULT 2500 NOT NULL,
	"lease_owner" text,
	"lease_expires_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"last_viewer_at" timestamp with time zone,
	"last_error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulation_controls" ADD CONSTRAINT "simulation_controls_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_deliveries_match_seq" ON "deliveries" USING btree ("match_id","seq");--> statement-breakpoint
CREATE INDEX "idx_deliveries_match_innings_over" ON "deliveries" USING btree ("match_id","innings_number","over_number");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_innings_match_number" ON "innings" USING btree ("match_id","number");