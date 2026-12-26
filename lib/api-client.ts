/**
 * API Client for making type-safe API calls to the backend
 * Replaces server actions with API endpoints
 */

import type {
  GroupDetails,
  GroupRole,
  GroupSummary,
  InviteInfo,
} from "./groups-shared";
import type { Overview } from "./overview-shared";
import type {
  ProjectDetails,
  ProjectList,
  ProjectPullRequests,
  ProjectRepositoryInfo,
  ProjectTickets,
  PullRequestState,
  RepositoryOption,
  RepositoryRun,
  SavedTickets,
  TicketRun,
} from "./projects-shared";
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
  // True for the owner and members of groups the workflow is shared with
  canEdit?: boolean;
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

// AI API

type StreamMessage = {
  type: "operation" | "complete" | "error";
  operation?: {
    op:
      | "setName"
      | "setDescription"
      | "addNode"
      | "addEdge"
      | "removeNode"
      | "removeEdge"
      | "updateNode";
    name?: string;
    description?: string;
    node?: unknown;
    edge?: unknown;
    nodeId?: string;
    edgeId?: string;
    updates?: {
      position?: { x: number; y: number };
      data?: unknown;
    };
  };
  error?: string;
};

type StreamState = {
  buffer: string;
  currentData: WorkflowData;
};

type OperationHandler = (
  op: StreamMessage["operation"],
  state: StreamState
) => void;

function handleSetName(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (op?.name) {
    state.currentData.name = op.name;
  }
}

function handleSetDescription(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (op?.description) {
    state.currentData.description = op.description;
  }
}

function handleAddNode(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (op?.node) {
    state.currentData.nodes = [
      ...state.currentData.nodes,
      op.node as WorkflowNode,
    ];
  }
}

function handleAddEdge(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (op?.edge) {
    state.currentData.edges = [
      ...state.currentData.edges,
      op.edge as WorkflowEdge,
    ];
  }
}

function handleRemoveNode(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (op?.nodeId) {
    state.currentData.nodes = state.currentData.nodes.filter(
      (n) => n.id !== op.nodeId
    );
    state.currentData.edges = state.currentData.edges.filter(
      (e) => e.source !== op.nodeId && e.target !== op.nodeId
    );
  }
}

function handleRemoveEdge(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (op?.edgeId) {
    state.currentData.edges = state.currentData.edges.filter(
      (e) => e.id !== op.edgeId
    );
  }
}

function handleUpdateNode(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (op?.nodeId && op.updates) {
    state.currentData.nodes = state.currentData.nodes.map((n) => {
      if (n.id === op.nodeId) {
        return {
          ...n,
          ...(op.updates?.position ? { position: op.updates.position } : {}),
          ...(op.updates?.data
            ? { data: { ...n.data, ...op.updates.data } }
            : {}),
        };
      }
      return n;
    });
  }
}

const operationHandlers: Record<string, OperationHandler> = {
  setName: handleSetName,
  setDescription: handleSetDescription,
  addNode: handleAddNode,
  addEdge: handleAddEdge,
  removeNode: handleRemoveNode,
  removeEdge: handleRemoveEdge,
  updateNode: handleUpdateNode,
};

function applyOperation(
  op: StreamMessage["operation"],
  state: StreamState
): void {
  if (!op?.op) {
    return;
  }

  const handler = operationHandlers[op.op];
  if (handler) {
    handler(op, state);
  }
}

function processStreamLine(
  line: string,
  onUpdate: (data: WorkflowData) => void,
  state: StreamState
): void {
  if (!line.trim()) {
    return;
  }

  try {
    const message = JSON.parse(line) as StreamMessage;

    if (message.type === "operation" && message.operation) {
      applyOperation(message.operation, state);
      onUpdate({ ...state.currentData });
    } else if (message.type === "error") {
      console.error("[API Client] Error:", message.error);
      throw new Error(message.error);
    }
  } catch (error) {
    console.error("[API Client] Failed to parse JSONL line:", error);
  }
}

function processStreamChunk(
  value: Uint8Array,
  decoder: TextDecoder,
  onUpdate: (data: WorkflowData) => void,
  state: StreamState
): void {
  state.buffer += decoder.decode(value, { stream: true });

  // Process complete JSONL lines
  const lines = state.buffer.split("\n");
  state.buffer = lines.pop() || "";

  for (const line of lines) {
    processStreamLine(line, onUpdate, state);
  }
}

export const aiApi = {
  generate: (
    prompt: string,
    existingWorkflow?: {
      nodes: WorkflowNode[];
      edges: WorkflowEdge[];
      name?: string;
    }
  ) =>
    apiCall<WorkflowData>("/api/ai/generate", {
      method: "POST",
      body: JSON.stringify({ prompt, existingWorkflow }),
    }),
  generateStream: async (
    prompt: string,
    onUpdate: (data: WorkflowData) => void,
    existingWorkflow?: {
      nodes: WorkflowNode[];
      edges: WorkflowEdge[];
      name?: string;
    }
  ): Promise<WorkflowData> => {
    const response = await fetch("/api/ai/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt, existingWorkflow }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    if (!response.body) {
      throw new Error("No response body");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const state: StreamState = {
      buffer: "",
      currentData: existingWorkflow
        ? {
            nodes: existingWorkflow.nodes || [],
            edges: existingWorkflow.edges || [],
            name: existingWorkflow.name,
          }
        : { nodes: [], edges: [] },
    };

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        processStreamChunk(value, decoder, onUpdate, state);
      }

      return state.currentData;
    } finally {
      reader.releaseLock();
    }
  },
};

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
        status: "pending" | "running" | "success" | "error";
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
      status: string;
      nodeStatuses: Array<{
        nodeId: string;
        status: "pending" | "running" | "success" | "error";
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
// Tickets saved by workflows with the Save Ticket action
export const ticketApi = {
  getAll: () => apiCall<SavedTickets>("/api/tickets"),
};

export const api = {
  ai: aiApi,
  aiGateway: aiGatewayApi,
  group: groupApi,
  overview: overviewApi,
  project: projectApi,
  ticket: ticketApi,
  integration: integrationApi,
  user: userApi,
  workflow: workflowApi,
};
