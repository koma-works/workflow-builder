CREATE TABLE "jira_ticket_connections" (
	"ticket_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"checked_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "jira_ticket_connections_ticket_id_integration_id_pk" PRIMARY KEY("ticket_id","integration_id")
);
--> statement-breakpoint
ALTER TABLE "jira_tickets" DROP CONSTRAINT "jira_tickets_integration_id_integrations_id_fk";
--> statement-breakpoint
DROP INDEX "jira_tickets_issue_idx";--> statement-breakpoint
ALTER TABLE "jira_ticket_connections" ADD CONSTRAINT "jira_ticket_connections_ticket_id_jira_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."jira_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jira_ticket_connections" ADD CONSTRAINT "jira_ticket_connections_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jira_ticket_connections_integration_id_idx" ON "jira_ticket_connections" USING btree ("integration_id");--> statement-breakpoint
-- Written by hand: keep the newest copy of each ticket, shown to every connection that saved one
INSERT INTO "jira_ticket_connections" ("ticket_id", "integration_id", "checked_at")
SELECT first_value("id") OVER (PARTITION BY "jira_site", "issue_id" ORDER BY "jira_updated_at" DESC, "id"), "integration_id", "updated_at"
FROM "jira_tickets";--> statement-breakpoint
DELETE FROM "jira_tickets" WHERE "id" NOT IN (SELECT "ticket_id" FROM "jira_ticket_connections");--> statement-breakpoint
CREATE UNIQUE INDEX "jira_tickets_site_issue_idx" ON "jira_tickets" USING btree ("jira_site","issue_id");--> statement-breakpoint
ALTER TABLE "jira_tickets" DROP COLUMN "integration_id";