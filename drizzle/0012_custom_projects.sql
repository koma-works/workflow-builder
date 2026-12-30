CREATE TABLE "custom_projects" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"group_id" text,
	"user_id" text NOT NULL,
	"last_ticket_number" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "custom_ticket_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_id" text NOT NULL,
	"workflow_id" text,
	"body" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "custom_tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "custom_projects" ADD CONSTRAINT "custom_projects_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_projects" ADD CONSTRAINT "custom_projects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_ticket_comments" ADD CONSTRAINT "custom_ticket_comments_ticket_id_custom_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."custom_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_ticket_comments" ADD CONSTRAINT "custom_ticket_comments_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_tickets" ADD CONSTRAINT "custom_tickets_project_id_custom_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."custom_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_projects_group_idx" ON "custom_projects" USING btree ("group_id","key") WHERE "custom_projects"."group_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_projects_user_idx" ON "custom_projects" USING btree ("user_id","key") WHERE "custom_projects"."group_id" is null;--> statement-breakpoint
CREATE INDEX "custom_ticket_comments_ticket_id_idx" ON "custom_ticket_comments" USING btree ("ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX "custom_tickets_project_number_idx" ON "custom_tickets" USING btree ("project_id","number");