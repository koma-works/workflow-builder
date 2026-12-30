CREATE TABLE "repository_files" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text,
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"full_name" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"size" integer NOT NULL,
	"contents" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "repository_files" ADD CONSTRAINT "repository_files_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repository_files" ADD CONSTRAINT "repository_files_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "repository_files_group_idx" ON "repository_files" USING btree ("group_id","provider","full_name","kind","name") WHERE "repository_files"."group_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "repository_files_user_idx" ON "repository_files" USING btree ("user_id","provider","full_name","kind","name") WHERE "repository_files"."group_id" is null;