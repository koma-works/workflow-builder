import type { DiagramData } from "@komaworks/diagram-editor/format";
import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { GroupRole } from "../groups-shared";
import type {
  AddedFileContent,
  AddedFileKind,
  CustomTicketStatus,
  RepositoryProvider,
} from "../projects-shared";
import type { IntegrationType } from "../types/integration";
import { generateId } from "../utils/id";

// Better Auth tables
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  // Anonymous user tracking
  isAnonymous: boolean("is_anonymous").default(false),
  // Group the user is currently working in (new workflows go here).
  // Not managed by better-auth.
  activeGroupId: text("active_group_id").references(
    (): AnyPgColumn => groups.id,
    { onDelete: "set null" }
  ),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});

// Better Auth tables for AI apps that connect to the MCP server. The fields are
// set by its jwt and mcp plugins, so change them only when those do.

// Keys that sign the tokens of connected apps
export const jwks = pgTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  // Encrypted with BETTER_AUTH_SECRET
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at").notNull(),
  expiresAt: timestamp("expires_at"),
  alg: text("alg"),
  crv: text("crv"),
});

// Apps that asked to connect, also those that nobody agreed to
export const oauthClients = pgTable(
  "oauth_clients",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: text("subject_type"),
    scopes: text("scopes").array(),
    clientCredentialsScopes: text("client_credentials_scopes")
      .array()
      .default([]),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts").array(),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").array().notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean(
      "backchannel_logout_session_required"
    ),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types").array(),
    responseTypes: text("response_types").array(),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: text("reference_id"),
    metadata: jsonb("metadata"),
  },
  (table) => [index("oauth_clients_user_id_idx").on(table.userId)]
);

// What a token can be for: only the MCP server of this app
export const oauthResources = pgTable("oauth_resources", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean(
    "dpop_bound_access_tokens_required"
  ).default(false),
  disabled: boolean("disabled").default(false),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
});

export const oauthClientResources = pgTable(
  "oauth_client_resources",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResources.identifier, { onDelete: "cascade" }),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    uniqueIndex("oauth_client_resources_client_resource_idx").on(
      table.clientId,
      table.resourceId
    ),
    index("oauth_client_resources_resource_id_idx").on(table.resourceId),
  ]
);

// Keep an app connected. The tokens are stored as hashes.
export const oauthRefreshTokens = pgTable(
  "oauth_refresh_tokens",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => sessions.id, {
      onDelete: "set null",
    }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at"),
    revoked: timestamp("revoked"),
    rotatedAt: timestamp("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at"),
    authTime: timestamp("auth_time"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (table) => [
    index("oauth_refresh_tokens_client_id_idx").on(table.clientId),
    index("oauth_refresh_tokens_session_id_idx").on(table.sessionId),
    index("oauth_refresh_tokens_user_id_idx").on(table.userId),
    index("oauth_refresh_tokens_code_id_idx").on(table.authorizationCodeId),
  ]
);

// Only for tokens that aren't bound to the MCP server, which doesn't accept
// them. The plugin needs the table.
export const oauthAccessTokens = pgTable(
  "oauth_access_tokens",
  {
    id: text("id").primaryKey(),
    token: text("token").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => sessions.id, {
      onDelete: "set null",
    }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: text("refresh_id").references(() => oauthRefreshTokens.id, {
      onDelete: "cascade",
    }),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at"),
    revoked: timestamp("revoked"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (table) => [
    index("oauth_access_tokens_client_id_idx").on(table.clientId),
    index("oauth_access_tokens_session_id_idx").on(table.sessionId),
    index("oauth_access_tokens_user_id_idx").on(table.userId),
    index("oauth_access_tokens_code_id_idx").on(table.authorizationCodeId),
    index("oauth_access_tokens_refresh_id_idx").on(table.refreshId),
  ]
);

// The apps a person agreed to. Without a row here the MCP server refuses the
// app, so deleting it disconnects the app at once.
export const oauthConsents = pgTable(
  "oauth_consents",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text("scopes").array().notNull(),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    index("oauth_consents_client_id_idx").on(table.clientId),
    index("oauth_consents_user_id_idx").on(table.userId),
  ]
);

export const oauthClientAssertions = pgTable("oauth_client_assertions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
});

// Workflow visibility type
export type WorkflowVisibility = "private" | "public";

// Workflows table with user association
export const workflows = pgTable("workflows", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  name: text("name").notNull(),
  description: text("description"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  nodes: jsonb("nodes").notNull().$type<any[]>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  edges: jsonb("edges").notNull().$type<any[]>(),
  visibility: text("visibility")
    .notNull()
    .default("private")
    .$type<WorkflowVisibility>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Integrations table for storing user credentials
export const integrations = pgTable("integrations", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  type: text("type").notNull().$type<IntegrationType>(),
  // When set, the connection belongs to this group: every member can use it
  // and the group's owners/admins manage it. userId is then just the creator.
  // If the group is deleted, the connection falls back to its creator.
  groupId: text("group_id").references((): AnyPgColumn => groups.id, {
    onDelete: "set null",
  }),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - encrypted credentials stored as JSON
  config: jsonb("config").notNull().$type<any>(),
  // Whether this integration was created via OAuth (managed by app) vs manual entry
  isManaged: boolean("is_managed").default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Workflow executions table to track workflow runs
export const workflowExecutions = pgTable("workflow_executions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  workflowId: text("workflow_id")
    .notNull()
    .references(() => workflows.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  status: text("status")
    .notNull()
    .$type<"pending" | "running" | "success" | "error" | "cancelled">(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  input: jsonb("input").$type<Record<string, any>>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  output: jsonb("output").$type<any>(),
  error: text("error"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  duration: text("duration"), // Duration in milliseconds
});

// Workflow execution logs to track individual node executions
export const workflowExecutionLogs = pgTable("workflow_execution_logs", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  executionId: text("execution_id")
    .notNull()
    .references(() => workflowExecutions.id),
  nodeId: text("node_id").notNull(),
  nodeName: text("node_name").notNull(),
  nodeType: text("node_type").notNull(),
  status: text("status")
    .notNull()
    // "waiting" is for an approval gate that has no answer yet
    .$type<"pending" | "running" | "waiting" | "success" | "error">(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  input: jsonb("input").$type<any>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  output: jsonb("output").$type<any>(),
  error: text("error"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  duration: text("duration"), // Duration in milliseconds
  timestamp: timestamp("timestamp").notNull().defaultNow(),
});

// API Keys table for webhook authentication
export const apiKeys = pgTable("api_keys", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name"), // Optional label for the API key
  // When set, the key belongs to this group and can trigger webhooks of any
  // workflow shared with the group. Deleted together with the group.
  groupId: text("group_id").references((): AnyPgColumn => groups.id, {
    onDelete: "cascade",
  }),
  keyHash: text("key_hash").notNull(), // Store hashed version of the key
  keyPrefix: text("key_prefix").notNull(), // Store first few chars for display (e.g., "wf_abc...")
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
});

// Groups (tenants). Users can belong to many groups, and workflows and
// integrations can be shared with many groups.

export const groups = pgTable("groups", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  name: text("name").notNull(),
  // Secret token used in the invite link. Separate from the id so it can be
  // rotated (revoking old links) without changing the group.
  inviteToken: text("invite_token").notNull().unique(),
  // Logo stored inline (base64) to avoid needing blob storage
  logoData: text("logo_data"),
  logoMimeType: text("logo_mime_type"),
  createdBy: text("created_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member").$type<GroupRole>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.userId] }),
    index("group_members_user_id_idx").on(table.userId),
  ]
);

// Workflows shared with groups
export const workflowGroups = pgTable(
  "workflow_groups",
  {
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workflowId, table.groupId] }),
    index("workflow_groups_group_id_idx").on(table.groupId),
  ]
);

// Integrations (connections) shared with groups
export const integrationGroups = pgTable(
  "integration_groups",
  {
    integrationId: text("integration_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.integrationId, table.groupId] }),
    index("integration_groups_group_id_idx").on(table.groupId),
  ]
);

// Projects that only exist in this app
export const customProjects = pgTable(
  "custom_projects",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    key: text("key").notNull(),
    name: text("name").notNull(),
    // Group that sees the project. Without one, only the creator sees it.
    groupId: text("group_id").references((): AnyPgColumn => groups.id, {
      onDelete: "cascade",
    }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    // Number of the newest ticket. The number of a deleted one isn't used again.
    lastTicketNumber: integer("last_ticket_number").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("custom_projects_group_idx")
      .on(table.groupId, table.key)
      .where(sql`${table.groupId} is not null` as any),
    uniqueIndex("custom_projects_user_idx")
      .on(table.userId, table.key)
      .where(sql`${table.groupId} is null` as any),
  ]
);

export const customTickets = pgTable(
  "custom_tickets",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    projectId: text("project_id")
      .notNull()
      .references(() => customProjects.id, { onDelete: "cascade" }),
    // The ticket key is the project key and this number, such as APP-12
    number: integer("number").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    status: text("status").notNull().$type<CustomTicketStatus>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("custom_tickets_project_number_idx").on(
      table.projectId,
      table.number
    ),
  ]
);

// Comments that the Update Ticket step leaves on custom tickets
export const customTicketComments = pgTable(
  "custom_ticket_comments",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => customTickets.id, { onDelete: "cascade" }),
    // The workflow that wrote it
    workflowId: text("workflow_id").references(() => workflows.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("custom_ticket_comments_ticket_id_idx").on(table.ticketId)]
);

// Repositories linked to a project. A Jira project is read from Jira, so it is
// identified by its site and key. A custom project has the site "custom".
export const projectRepositories = pgTable(
  "project_repositories",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    // Host of the Jira site, for example "my-team.atlassian.net", or "custom"
    jiraSite: text("jira_site").notNull(),
    projectKey: text("project_key").notNull(),
    // Group that sees the link. Without one, only the creator sees it.
    groupId: text("group_id").references((): AnyPgColumn => groups.id, {
      onDelete: "cascade",
    }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    // Connection used to read the repository
    integrationId: text("integration_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().$type<RepositoryProvider>(),
    // "workspace/repository" on Bitbucket, "owner/repository" on GitHub
    fullName: text("full_name").notNull(),
    defaultBranch: text("default_branch"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_repositories_group_idx")
      .on(
        table.groupId,
        table.jiraSite,
        table.projectKey,
        table.provider,
        table.fullName
      )
      .where(sql`${table.groupId} is not null` as any),
    uniqueIndex("project_repositories_user_idx")
      .on(
        table.userId,
        table.jiraSite,
        table.projectKey,
        table.provider,
        table.fullName
      )
      .where(sql`${table.groupId} is null` as any),
  ]
);

// Files and skills that people added for the agents that work on a repository.
// They belong to the group and the repository, not to one project's link.
export const repositoryFiles = pgTable(
  "repository_files",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    // Group that sees and uses it. Without one, only the creator does.
    groupId: text("group_id").references((): AnyPgColumn => groups.id, {
      onDelete: "cascade",
    }),
    // Who added it, or replaced it last
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    provider: text("provider").notNull().$type<RepositoryProvider>(),
    // Lower case, because both Git hosts ignore case in these names
    fullName: text("full_name").notNull(),
    kind: text("kind").notNull().$type<AddedFileKind>(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // In bytes, of all contents together
    size: integer("size").notNull(),
    // One for a file. A skill has SKILL.md and maybe others.
    contents: jsonb("contents").notNull().$type<AddedFileContent[]>(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("repository_files_group_idx")
      .on(
        table.groupId,
        table.provider,
        table.fullName,
        table.kind,
        table.name
      )
      .where(sql`${table.groupId} is not null` as any),
    uniqueIndex("repository_files_user_idx")
      .on(
        table.userId,
        table.provider,
        table.fullName,
        table.kind,
        table.name
      )
      .where(sql`${table.groupId} is null` as any),
  ]
);

// Jira tickets saved by the Save Ticket action, with their project. Every group
// shares the one copy of a ticket. jiraTicketConnections says who sees it.
export const jiraTickets = pgTable(
  "jira_tickets",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    // Host of the Jira site, for example "my-team.atlassian.net"
    jiraSite: text("jira_site").notNull(),
    // Jira's own ID, unique in its site. The key changes when a ticket moves to another project.
    issueId: text("issue_id").notNull(),
    ticketKey: text("ticket_key").notNull(),
    projectKey: text("project_key").notNull(),
    projectName: text("project_name").notNull(),
    summary: text("summary").notNull(),
    description: text("description").notNull(),
    status: text("status"),
    statusCategory: text("status_category"),
    issueType: text("issue_type"),
    priority: text("priority"),
    assignee: text("assignee"),
    labels: jsonb("labels").notNull().$type<string[]>(),
    url: text("url").notNull(),
    jiraUpdatedAt: timestamp("jira_updated_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    // When a newer version of the ticket was saved
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("jira_tickets_site_issue_idx").on(
      table.jiraSite,
      table.issueId
    ),
  ]
);

// The Jira connections that saved a ticket. Whoever can use one of them sees
// the ticket, as long as the connection can still open it in Jira.
export const jiraTicketConnections = pgTable(
  "jira_ticket_connections",
  {
    ticketId: text("ticket_id")
      .notNull()
      .references(() => jiraTickets.id, { onDelete: "cascade" }),
    integrationId: text("integration_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
    // When Jira last let the connection open the ticket
    checkedAt: timestamp("checked_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.ticketId, table.integrationId] }),
    index("jira_ticket_connections_integration_id_idx").on(table.integrationId),
  ]
);

// Diagrams drawn in the app, such as the charts in the docs
export const diagrams = pgTable(
  "diagrams",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    // Group that sees the diagram. Without one, only the creator sees it.
    groupId: text("group_id").references((): AnyPgColumn => groups.id, {
      onDelete: "set null",
    }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    // The title is in here too
    data: jsonb("data").notNull().$type<DiagramData>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("diagrams_group_id_idx").on(table.groupId)]
);

// Relations
export const workflowExecutionsRelations = relations(
  workflowExecutions,
  ({ one }) => ({
    workflow: one(workflows, {
      fields: [workflowExecutions.workflowId],
      references: [workflows.id],
    }),
  })
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Workflow = typeof workflows.$inferSelect;
export type NewWorkflow = typeof workflows.$inferInsert;
export type Integration = typeof integrations.$inferSelect;
export type NewIntegration = typeof integrations.$inferInsert;
export type WorkflowExecution = typeof workflowExecutions.$inferSelect;
export type NewWorkflowExecution = typeof workflowExecutions.$inferInsert;
export type WorkflowExecutionLog = typeof workflowExecutionLogs.$inferSelect;
export type NewWorkflowExecutionLog = typeof workflowExecutionLogs.$inferInsert;
export type ApiKey = typeof apiKeys.$inferSelect;
export type Group = typeof groups.$inferSelect;
export type NewGroup = typeof groups.$inferInsert;
export type GroupMember = typeof groupMembers.$inferSelect;
export type ProjectRepository = typeof projectRepositories.$inferSelect;
export type RepositoryFile = typeof repositoryFiles.$inferSelect;
export type CustomProject = typeof customProjects.$inferSelect;
export type CustomTicket = typeof customTickets.$inferSelect;
export type JiraTicket = typeof jiraTickets.$inferSelect;
export type NewJiraTicket = typeof jiraTickets.$inferInsert;
export type Diagram = typeof diagrams.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
