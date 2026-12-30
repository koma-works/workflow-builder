/**
 * API Client for making type-safe API calls to the backend
 * Replaces server actions with API endpoints
 */

import type { DiagramData } from "@komaworks/diagram-editor/format";
import type { Approval, ApprovalDecision } from "./approval-shared";
import type { ConnectedApps } from "./connected-apps-shared";
import type { SavedDiagram, SavedDiagrams } from "./diagrams-shared";
import type {
  GroupDetails,
  GroupRole,
  GroupSummary,
  InviteInfo,
} from "./groups-shared";
import type { Overview } from "./overview-shared";
import type {
  AddedFile,
  AddedFileDetails,
  AddedFileInput,
  CustomTicketDetails,
  CustomTicketInput,
  Project,
  ProjectDetails,
  ProjectList,
  ProjectPullRequests,
  ProjectRepositoryInfo,
  ProjectTickets,
  PullRequestState,
  RepositoryKnowledge,
  RepositoryOption,
  RepositoryRun,
  SavedTickets,
  Ticket,
  TicketRun,
} from "./projects-shared";
import { CUSTOM_SOURCE } from "./projects-shared";
import type { SingleNodeRunRequest } from "./single-node-run";
import type { IntegrationConfig, IntegrationType } from "./types/integration";
import type { WorkflowEdge, WorkflowNode } from "./workflow-store";

// Workflow data types
export type WorkflowVisibility = "private" | "public";

export type WorkflowData = {
  id?: string;
  name?: string;
  description?: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  visibility?: WorkflowVisibility;
};

export type SavedWorkflow = WorkflowData & {
  id: string;
  name: string;
  visibility: WorkflowVisibility;
  createdAt: string;
  updatedAt: string;
  // True when the current user created the workflow
  isOwner?: boolean;
  // True when the current user may change and run it, not only look at it
  canEdit?: boolean;
  // True when they may see its runs. Not so for a public workflow of others
  canViewRuns?: boolean;
  sharedGroupIds?: string[];
};

// API error class
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

// Helper function to make API calls
async function apiCall<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await fetch(endpoint, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ error: "Unknown error" }));
    throw new ApiError(response.status, error.error || "Request failed");
  }

  return response.json();
}

export type Integration = {
  id: string;
  name: string;
  type: IntegrationType;
  isManaged?: boolean;
  // True when the user can see/edit the credentials (personal owner, or an
  // owner/admin of the group that owns it)
  isOwner?: boolean;
  // Group that owns the connection, if any
  groupId?: string | null;
  groupName?: string | null;
  createdAt: string;
  updatedAt: string;
  // Names of the config values that are filled in. Only for those who can edit
  configuredKeys?: string[];
};

export type IntegrationWithConfig = Integration & {
  config: IntegrationConfig;
};

// AI Gateway types
export type AiGatewayStatusResponse = {
  enabled: boolean;
  signedIn: boolean;
  isVercelUser: boolean;
  hasManagedKey: boolean;
  managedIntegrationId?: string;
};

export type AiGatewayConsentResponse = {
  success: boolean;
  hasManagedKey: boolean;
  managedIntegrationId?: string;
  error?: string;
};

export type VercelTeam = {
  id: string;
  name: string;
  slug: string;
  avatar?: string;
  isPersonal: boolean;
};

export type AiGatewayTeamsResponse = {
  teams: VercelTeam[];
};

// Integration API
export const integrationApi = {
  // List all integrations
  getAll: (type?: IntegrationType) =>
    apiCall<Integration[]>(`/api/integrations${type ? `?type=${type}` : ""}`),

  // Get single integration with config
  get: (id: string) =>
    apiCall<IntegrationWithConfig>(`/api/integrations/${id}`),

  // Create integration
  create: (data: {
    name: string;
    type: IntegrationType;
    config: IntegrationConfig;
    // Create the connection for a group instead of personally
    groupId?: string | null;
  }) =>
    apiCall<Integration>("/api/integrations", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Update integration. Config values that are left out are kept
  update: (id: string, data: { name?: string; config?: IntegrationConfig }) =>
    apiCall<IntegrationWithConfig>(`/api/integrations/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  // Delete integration
  delete: (id: string) =>
    apiCall<{ success: boolean }>(`/api/integrations/${id}`, {
      method: "DELETE",
    }),

  // Test existing integration connection, optionally with unsaved changes
  testConnection: (integrationId: string, changes?: IntegrationConfig) =>
    apiCall<{ status: "success" | "error"; message: string }>(
      `/api/integrations/${integrationId}/test`,
      {
        method: "POST",
        body: JSON.stringify({ config: changes }),
      }
    ),

  // Test credentials without saving
  testCredentials: (data: {
    type: IntegrationType;
    config: IntegrationConfig;
  }) =>
    apiCall<{ status: "success" | "error"; message: string }>(
      "/api/integrations/test",
      {
        method: "POST",
        body: JSON.stringify(data),
      }
    ),
};

// User API
export const userApi = {
  get: () =>
    apiCall<{
      id: string;
      name: string | null;
      email: string;
      image: string | null;
      isAnonymous: boolean | null;
      providerId: string | null;
    }>("/api/user"),

  update: (data: { name?: string; email?: string }) =>
    apiCall<{ success: boolean }>("/api/user", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
};

// Workflow API
export const workflowApi = {
  // Get all workflows
  getAll: () => apiCall<SavedWorkflow[]>("/api/workflows"),

  // Get a specific workflow
  getById: (id: string) => apiCall<SavedWorkflow>(`/api/workflows/${id}`),

  // Create a new workflow
  create: (workflow: Omit<WorkflowData, "id">) =>
    apiCall<SavedWorkflow>("/api/workflows/create", {
      method: "POST",
      body: JSON.stringify(workflow),
    }),

  // Update a workflow
  update: (id: string, workflow: Partial<WorkflowData>) =>
    apiCall<SavedWorkflow>(`/api/workflows/${id}`, {
      method: "PATCH",
      body: JSON.stringify(workflow),
    }),

  // Delete a workflow
  delete: (id: string) =>
    apiCall<{ success: boolean }>(`/api/workflows/${id}`, {
      method: "DELETE",
    }),

  // Duplicate a workflow
  duplicate: (id: string) =>
    apiCall<SavedWorkflow>(`/api/workflows/${id}/duplicate`, {
      method: "POST",
    }),

  // Get current workflow state
  getCurrent: () => apiCall<WorkflowData>("/api/workflows/current"),

  // Save current workflow state
  saveCurrent: (nodes: WorkflowNode[], edges: WorkflowEdge[]) =>
    apiCall<WorkflowData>("/api/workflows/current", {
      method: "POST",
      body: JSON.stringify({ nodes, edges }),
    }),

  // Execute workflow
  execute: (id: string, input: Record<string, unknown> = {}) =>
    apiCall<{
      executionId: string;
      status: string;
      output?: unknown;
      error?: string;
      duration?: number;
    }>(`/api/workflow/${id}/execute`, {
      method: "POST",
      body: JSON.stringify({ input }),
    }),

  // Execute one step of the saved workflow, without the steps after it
  executeNode: (id: string, request: SingleNodeRunRequest) =>
    apiCall<{ executionId: string; status: string }>(
      `/api/workflow/${id}/execute`,
      {
        method: "POST",
        body: JSON.stringify(request),
      }
    ),

  // Trigger workflow via webhook
  triggerWebhook: (id: string, input: Record<string, unknown> = {}) =>
    apiCall<{
      executionId: string;
      status: string;
    }>(`/api/workflows/${id}/webhook`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  // Get workflow code
  getCode: (id: string) =>
    apiCall<{ code: string; workflowName: string }>(
      `/api/workflows/${id}/code`
    ),

  // Get executions
  getExecutions: (id: string) =>
    apiCall<
      Array<{
        id: string;
        workflowId: string;
        userId: string;
        status: string;
        input: unknown;
        output: unknown;
        error: string | null;
        startedAt: Date;
        completedAt: Date | null;
        duration: string | null;
      }>
    >(`/api/workflows/${id}/executions`),

  // Delete executions
  deleteExecutions: (id: string) =>
    apiCall<{ success: boolean; deletedCount: number }>(
      `/api/workflows/${id}/executions`,
      {
        method: "DELETE",
      }
    ),

  // Approval gates that runs are paused at, and the included one
  getApprovals: (id: string, includedId?: string) =>
    apiCall<Approval[]>(
      `/api/workflows/${id}/approvals${includedId ? `?include=${includedId}` : ""}`
    ),

  // Answer an approval gate. An empty list of approved steps declines
  answerApproval: (approvalId: string, decision: ApprovalDecision) =>
    apiCall<{ success: boolean }>(`/api/approvals/${approvalId}`, {
      method: "POST",
      body: JSON.stringify(decision),
    }),

  // Get execution logs
  getExecutionLogs: (executionId: string) =>
    apiCall<{
      execution: {
        id: string;
        workflowId: string;
        userId: string;
        status: string;
        input: unknown;
        output: unknown;
        error: string | null;
        startedAt: Date;
        completedAt: Date | null;
        duration: string | null;
        workflow: {
          id: string;
          name: string;
          nodes: unknown;
          edges: unknown;
        };
      };
      logs: Array<{
        id: string;
        executionId: string;
        nodeId: string;
        nodeName: string;
        nodeType: string;
        status: "pending" | "running" | "waiting" | "success" | "error";
        input: unknown;
        output: unknown;
        error: string | null;
        startedAt: Date;
        completedAt: Date | null;
        duration: string | null;
      }>;
    }>(`/api/workflows/executions/${executionId}/logs`),

  // Get execution status
  getExecutionStatus: (executionId: string) =>
    apiCall<{
      status: "pending" | "running" | "success" | "error" | "cancelled";
      startedAt: string;
      completedAt: string | null;
      error: string | null;
      nodeStatuses: Array<{
        nodeId: string;
        status: "idle" | "waiting" | "pending" | "running" | "success" | "error";
      }>;
    }>(`/api/workflows/executions/${executionId}/status`),

  // Download workflow
  download: (id: string) =>
    apiCall<{
      success: boolean;
      files?: Record<string, string>;
      error?: string;
    }>(`/api/workflows/${id}/download`),

  // Auto-save with debouncing (kept for backwards compatibility)
  autoSaveCurrent: (() => {
    let autosaveTimeout: NodeJS.Timeout | null = null;
    const AUTOSAVE_DELAY = 2000;

    return (nodes: WorkflowNode[], edges: WorkflowEdge[]): void => {
      if (autosaveTimeout) {
        clearTimeout(autosaveTimeout);
      }

      autosaveTimeout = setTimeout(() => {
        workflowApi.saveCurrent(nodes, edges).catch((error) => {
          console.error("Auto-save failed:", error);
        });
      }, AUTOSAVE_DELAY);
    };
  })(),

  // Auto-save specific workflow with debouncing
  autoSaveWorkflow: (() => {
    let autosaveTimeout: NodeJS.Timeout | null = null;
    const AUTOSAVE_DELAY = 2000;

    return (
      id: string,
      data: Partial<WorkflowData>,
      debounce = true
    ): Promise<SavedWorkflow> | undefined => {
      if (!debounce) {
        return workflowApi.update(id, data);
      }

      if (autosaveTimeout) {
        clearTimeout(autosaveTimeout);
      }

      autosaveTimeout = setTimeout(() => {
        workflowApi.update(id, data).catch((error) => {
          console.error("Auto-save failed:", error);
        });
      }, AUTOSAVE_DELAY);
    };
  })(),
};

// AI Gateway API (User Keys feature)
export const aiGatewayApi = {
  // Get status (whether feature is enabled, user has managed key, etc.)
  getStatus: () => apiCall<AiGatewayStatusResponse>("/api/ai-gateway/status"),

  // Get available Vercel teams
  getTeams: () => apiCall<AiGatewayTeamsResponse>("/api/ai-gateway/teams"),

  // Grant consent and create managed API key
  consent: (teamId: string, teamName: string) =>
    apiCall<AiGatewayConsentResponse>("/api/ai-gateway/consent", {
      method: "POST",
      body: JSON.stringify({ teamId, teamName }),
    }),

  // Revoke consent and delete managed API key
  revokeConsent: () =>
    apiCall<AiGatewayConsentResponse>("/api/ai-gateway/consent", {
      method: "DELETE",
    }),
};

// Overview API
export const overviewApi = {
  get: () => apiCall<Overview>("/api/overview"),
};

// Projects API. A project is read from Jira through the given connection
function projectUrl(
  projectKey: string,
  path: string,
  params: Record<string, string>
) {
  return `/api/projects/${encodeURIComponent(projectKey)}${path}?${new URLSearchParams(params)}`;
}

export const projectApi = {
  getAll: () => apiCall<ProjectList>("/api/projects"),

  // Custom projects, which only exist in this app
  create: (project: { name: string; key: string }) =>
    apiCall<Project>("/api/projects", {
      method: "POST",
      body: JSON.stringify(project),
    }),

  rename: (projectKey: string, name: string) =>
    apiCall<{ success: boolean }>(
      projectUrl(projectKey, "", { connection: CUSTOM_SOURCE }),
      { method: "PATCH", body: JSON.stringify({ name }) }
    ),

  delete: (projectKey: string) =>
    apiCall<{ success: boolean }>(
      projectUrl(projectKey, "", { connection: CUSTOM_SOURCE }),
      { method: "DELETE" }
    ),

  createTicket: (projectKey: string, ticket: CustomTicketInput) =>
    apiCall<Ticket>(
      projectUrl(projectKey, "/tickets", { connection: CUSTOM_SOURCE }),
      { method: "POST", body: JSON.stringify(ticket) }
    ),

  get: (projectKey: string, connection: string, statuses: string[] | null = null, assignee: string | null = null) =>
    apiCall<ProjectDetails>(projectUrl(projectKey, "", { connection, statuses: statuses?.join(",") || "", assignee: assignee || "" })),

  getTickets: (
    projectKey: string,
    connection: string,
    filter: { search: string; includeDone: boolean; statuses: string[] | null; assignee: string | null }
  ) =>
    apiCall<ProjectTickets>(
      projectUrl(projectKey, "/tickets", {
        connection,
        search: filter.search,
        includeDone: String(filter.includeDone),
        ...(filter.statuses && filter.statuses.length > 0 ? { statuses: filter.statuses.join(",") } : {}),
        ...(filter.assignee ? { assignee: filter.assignee } : {}),
      })
    ),

  // Newest run of each ticket that was started
  getRuns: (projectKey: string, connection: string) =>
    apiCall<TicketRun[]>(projectUrl(projectKey, "/runs", { connection })),

  getPullRequests: (
    projectKey: string,
    connection: string,
    state: PullRequestState
  ) =>
    apiCall<ProjectPullRequests>(
      projectUrl(projectKey, "/pull-requests", { connection, state })
    ),

  // Repositories a Bitbucket or GitHub connection can read
  searchRepositories: (integrationId: string, search: string) =>
    apiCall<RepositoryOption[]>(
      `/api/repositories?${new URLSearchParams({ integrationId, search })}`
    ),

  linkRepository: (
    projectKey: string,
    connection: string,
    repository: { integrationId: string; fullName: string }
  ) =>
    apiCall<ProjectRepositoryInfo>(
      projectUrl(projectKey, "/repositories", { connection }),
      { method: "POST", body: JSON.stringify(repository) }
    ),

  // Newest initialization of each linked repository
  getRepositoryRuns: (projectKey: string, connection: string) =>
    apiCall<RepositoryRun[]>(
      projectUrl(projectKey, "/repositories/runs", { connection })
    ),

  // What was saved about a linked repository, or null
  getRepositoryKnowledge: (
    projectKey: string,
    connection: string,
    repositoryId: string
  ) =>
    apiCall<RepositoryKnowledge | null>(
      projectUrl(projectKey, `/repositories/${repositoryId}/knowledge`, {
        connection,
      })
    ),

  // Files and skills that people added for the agents of a repository
  getAddedFiles: (
    projectKey: string,
    connection: string,
    repositoryId: string
  ) =>
    apiCall<AddedFile[]>(
      projectUrl(projectKey, `/repositories/${repositoryId}/files`, {
        connection,
      })
    ),

  // Replaces one with the same name
  addFile: (
    projectKey: string,
    connection: string,
    repositoryId: string,
    file: AddedFileInput
  ) =>
    apiCall<AddedFile>(
      projectUrl(projectKey, `/repositories/${repositoryId}/files`, {
        connection,
      }),
      { method: "POST", body: JSON.stringify(file) }
    ),

  getAddedFile: (
    projectKey: string,
    connection: string,
    repositoryId: string,
    fileId: string
  ) =>
    apiCall<AddedFileDetails>(
      projectUrl(projectKey, `/repositories/${repositoryId}/files/${fileId}`, {
        connection,
      })
    ),

  removeAddedFile: (
    projectKey: string,
    connection: string,
    repositoryId: string,
    fileId: string
  ) =>
    apiCall<{ success: boolean }>(
      projectUrl(projectKey, `/repositories/${repositoryId}/files/${fileId}`, {
        connection,
      }),
      { method: "DELETE" }
    ),

  unlinkRepository: (
    projectKey: string,
    connection: string,
    repositoryId: string
  ) =>
    apiCall<{ success: boolean }>(
      projectUrl(projectKey, `/repositories/${repositoryId}`, { connection }),
      { method: "DELETE" }
    ),
};

// Groups API (multi-tenancy)
export const groupApi = {
  getAll: () => apiCall<GroupSummary[]>("/api/groups"),

  getById: (id: string) => apiCall<GroupDetails>(`/api/groups/${id}`),

  create: (name: string) =>
    apiCall<GroupSummary>("/api/groups", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  rename: (id: string, name: string) =>
    apiCall<{ success: boolean }>(`/api/groups/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),

  delete: (id: string) =>
    apiCall<{ success: boolean }>(`/api/groups/${id}`, { method: "DELETE" }),

  setActive: (groupId: string) =>
    apiCall<{ activeGroupId: string }>("/api/groups/active", {
      method: "PUT",
      body: JSON.stringify({ groupId }),
    }),

  rotateInvite: (id: string) =>
    apiCall<{ inviteUrl: string }>(`/api/groups/${id}/invite`, {
      method: "POST",
    }),

  uploadLogo: async (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    // No JSON content type: the browser sets the multipart boundary
    const response = await fetch(`/api/groups/${id}/logo`, {
      method: "PUT",
      body: form,
    });
    if (!response.ok) {
      const error = await response
        .json()
        .catch(() => ({ error: "Unknown error" }));
      throw new ApiError(response.status, error.error || "Upload failed");
    }
    return (await response.json()) as { logoUrl: string };
  },

  removeLogo: (id: string) =>
    apiCall<{ success: boolean }>(`/api/groups/${id}/logo`, {
      method: "DELETE",
    }),

  setMemberRole: (groupId: string, userId: string, role: GroupRole) =>
    apiCall<{ success: boolean }>(`/api/groups/${groupId}/members/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),

  removeMember: (groupId: string, userId: string) =>
    apiCall<{ success: boolean }>(`/api/groups/${groupId}/members/${userId}`, {
      method: "DELETE",
    }),

  // Invites
  getInvite: (token: string) => apiCall<InviteInfo>(`/api/invites/${token}`),

  rememberInvite: (token: string) =>
    apiCall<{ success: boolean }>(`/api/invites/${token}`, { method: "POST" }),

  acceptInvite: (token: string) =>
    apiCall<{ groupId: string; groupName: string; alreadyMember: boolean }>(
      `/api/invites/${token}/accept`,
      { method: "POST" }
    ),

  // Sharing
  getWorkflowGroups: (workflowId: string) =>
    apiCall<{ groupIds: string[] }>(`/api/workflows/${workflowId}/groups`),

  setWorkflowGroups: (workflowId: string, groupIds: string[]) =>
    apiCall<{ groupIds: string[] }>(`/api/workflows/${workflowId}/groups`, {
      method: "PUT",
      body: JSON.stringify({ groupIds }),
    }),

  getIntegrationGroups: (integrationId: string) =>
    apiCall<{ groupIds: string[] }>(
      `/api/integrations/${integrationId}/groups`
    ),

  setIntegrationGroups: (integrationId: string, groupIds: string[]) =>
    apiCall<{ groupIds: string[] }>(
      `/api/integrations/${integrationId}/groups`,
      { method: "PUT", body: JSON.stringify({ groupIds }) }
    ),
};

// Export all APIs as a single object
// Jira tickets saved by the Save Ticket action, and custom tickets
export const ticketApi = {
  getAll: () => apiCall<SavedTickets>("/api/tickets"),

  /** Updates a saved Jira ticket with what Jira has now */
  sync: (id: string) =>
    apiCall<{ isRemoved: boolean }>(`/api/tickets/${id}/sync`, {
      method: "POST",
    }),

  // Custom tickets
  get: (id: string) => apiCall<CustomTicketDetails>(`/api/tickets/${id}`),

  update: (id: string, changes: Partial<CustomTicketInput>) =>
    apiCall<{ success: boolean }>(`/api/tickets/${id}`, {
      method: "PATCH",
      body: JSON.stringify(changes),
    }),

  delete: (id: string) =>
    apiCall<{ success: boolean }>(`/api/tickets/${id}`, { method: "DELETE" }),
};

export const diagramApi = {
  /** Diagrams of the active group */
  getAll: () => apiCall<SavedDiagrams>("/api/diagrams"),

  get: (id: string) => apiCall<SavedDiagram>(`/api/diagrams/${id}`),

  create: (diagram: DiagramData) =>
    apiCall<{ id: string }>("/api/diagrams", {
      method: "POST",
      body: JSON.stringify({ diagram }),
    }),

  /** Fails with status 409 if someone else saved it after updatedAt */
  update: (id: string, diagram: DiagramData, updatedAt: string) =>
    apiCall<{ updatedAt: string }>(`/api/diagrams/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ diagram, updatedAt }),
    }),

  delete: (id: string) =>
    apiCall<{ success: boolean }>(`/api/diagrams/${id}`, { method: "DELETE" }),
};

// AI apps that use the MCP server
export const connectedAppApi = {
  list: () => apiCall<ConnectedApps>("/api/connected-apps"),
  disconnect: (id: string) =>
    apiCall<{ success: boolean }>(
      `/api/connected-apps?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),
};

export const api = {
  aiGateway: aiGatewayApi,
  connectedApp: connectedAppApi,
  diagram: diagramApi,
  group: groupApi,
  overview: overviewApi,
  project: projectApi,
  ticket: ticketApi,
  integration: integrationApi,
  user: userApi,
  workflow: workflowApi,
};
