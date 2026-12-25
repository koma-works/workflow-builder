CREATE TABLE "project_repositories" (
	"id" text PRIMARY KEY NOT NULL,
	"jira_site" text NOT NULL,
	"project_key" text NOT NULL,
	"group_id" text,
	"user_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"provider" text NOT NULL,
	"full_name" text NOT NULL,
	"default_branch" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "project_repositories" ADD CONSTRAINT "project_repositories_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_repositories" ADD CONSTRAINT "project_repositories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_repositories" ADD CONSTRAINT "project_repositories_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_repositories_group_idx" ON "project_repositories" USING btree ("group_id","jira_site","project_key","provider","full_name") WHERE "project_repositories"."group_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "project_repositories_user_idx" ON "project_repositories" USING btree ("user_id","jira_site","project_key","provider","full_name") WHERE "project_repositories"."group_id" is null;