CREATE TABLE "jira_tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"integration_id" text NOT NULL,
	"jira_site" text NOT NULL,
	"issue_id" text NOT NULL,
	"ticket_key" text NOT NULL,
	"project_key" text NOT NULL,
	"project_name" text NOT NULL,
	"summary" text NOT NULL,
	"description" text NOT NULL,
	"status" text,
	"status_category" text,
	"issue_type" text,
	"priority" text,
	"assignee" text,
	"labels" jsonb NOT NULL,
	"url" text NOT NULL,
	"jira_updated_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "jira_tickets" ADD CONSTRAINT "jira_tickets_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "jira_tickets_issue_idx" ON "jira_tickets" USING btree ("integration_id","issue_id");