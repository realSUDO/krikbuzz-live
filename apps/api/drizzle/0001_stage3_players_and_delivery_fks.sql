CREATE TABLE "players" (
	"id" text PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"team_code" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"batting_order" integer NOT NULL,
	CONSTRAINT "chk_players_role" CHECK ("players"."role" IN ('batter', 'bowler', 'all_rounder', 'keeper')),
	CONSTRAINT "chk_players_batting_order" CHECK ("players"."batting_order" BETWEEN 1 AND 11)
);
--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "striker_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "non_striker_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "bowler_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "dismissed_player_id" text;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_players_match_team_order" ON "players" USING btree ("match_id","team_code","batting_order");--> statement-breakpoint
CREATE INDEX "idx_players_match_team" ON "players" USING btree ("match_id","team_code");--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_striker_id_players_id_fk" FOREIGN KEY ("striker_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_non_striker_id_players_id_fk" FOREIGN KEY ("non_striker_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_bowler_id_players_id_fk" FOREIGN KEY ("bowler_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_dismissed_player_id_players_id_fk" FOREIGN KEY ("dismissed_player_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_deliveries_striker" ON "deliveries" USING btree ("striker_id");--> statement-breakpoint
CREATE INDEX "idx_deliveries_bowler" ON "deliveries" USING btree ("bowler_id");--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "chk_deliveries_seq" CHECK ("deliveries"."seq" > 0);--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "chk_deliveries_innings_number" CHECK ("deliveries"."innings_number" IN (1, 2));--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "chk_deliveries_over_number" CHECK ("deliveries"."over_number" > 0);--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "chk_deliveries_ball_in_over" CHECK ("deliveries"."ball_in_over" BETWEEN 1 AND 6);--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "chk_deliveries_extra_type" CHECK ("deliveries"."extra_type" IN ('none', 'wide', 'no_ball', 'bye', 'leg_bye'));--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "chk_deliveries_wicket_type" CHECK ("deliveries"."wicket_type" IS NULL OR "deliveries"."wicket_type" IN ('bowled', 'caught', 'lbw', 'stumped', 'run_out', 'hit_wicket'));--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "chk_deliveries_total_runs" CHECK ("deliveries"."total_runs" = "deliveries"."batter_runs" + "deliveries"."extra_runs");--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "chk_innings_number" CHECK ("innings"."number" IN (1, 2));--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "chk_innings_status" CHECK ("innings"."status" IN ('pending', 'in_progress', 'completed'));--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "chk_innings_wickets" CHECK ("innings"."wickets" BETWEEN 0 AND 10);--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "chk_innings_legal_balls" CHECK ("innings"."legal_balls" >= 0);--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "chk_innings_total_runs" CHECK ("innings"."total_runs" >= 0);--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "chk_matches_status" CHECK ("matches"."status" IN ('scheduled', 'live', 'innings_break', 'completed'));--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "chk_matches_current_innings" CHECK ("matches"."current_innings" IN (1, 2));--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "chk_matches_max_overs" CHECK ("matches"."max_overs" > 0);--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "chk_matches_last_seq" CHECK ("matches"."last_seq" >= 0);--> statement-breakpoint
ALTER TABLE "simulation_controls" ADD CONSTRAINT "chk_simulation_controls_mode" CHECK ("simulation_controls"."mode" IN ('AUTO', 'ALWAYS', 'MANUAL'));--> statement-breakpoint
ALTER TABLE "simulation_controls" ADD CONSTRAINT "chk_simulation_controls_interval" CHECK ("simulation_controls"."interval_ms" >= 250);