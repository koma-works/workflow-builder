import "server-only";

import { tool } from "ai";
import { z } from "zod";
import { getActionApproval } from "@/lib/action-approval";
import { ASK_FIRST_KEY } from "@/lib/approval-shared";
import { getAgentRun, listAgentRuns } from "@/lib/db/agent";
import { getAccessibleWorkflow } from "@/lib/db/groups";
import { getOverview } from "@/lib/db/overview";
import {
  countRepositories,
  listProjectConnections,
  listProjectRepositories,
  type ProjectScope,
} from "@/lib/db/projects";
import {
  getCustomProject,
  listCustomProjects,
  listCustomTickets,
  searchCustomTickets,
} from "@/lib/db/custom-projects";
import { listJiraTickets } from "@/lib/db/tickets";
import { getJiraSiteHost, searchTickets } from "@/lib/projects/jira";
import { ProjectError } from "@/lib/projects/project-error";
import { CUSTOM_SOURCE, isCustomProject } from "@/lib/projects-shared";
import { getWebhookFields } from "@/lib/ticket-launch";
import { upgradeNodes } from "@/lib/upgrade-nodes";
import { redactSensitiveData } from "@/lib/utils/redact";
import type { WorkflowNode } from "@/lib/workflow-store";
import type { AgentSource, ReadResult } from "./agent-shared";
import { getBuildingRules } from "./building-rules";
import { readOnboardingStatus } from "./onboarding-status";

const MAX_WORKFLOWS = 100;
const MAX_RUNS = 30;
const MAX_TICKETS = 30;
const MAX_TEXT = 1500;
const MAX_QUOTE = 300;

type Run = Awaited<ReturnType<typeof listAgentRuns>>[number];

function shorten(value: unknown, max = MAX_TEXT): string | undefined {
  if (value === null || value === undefined) {
    return;
  }
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

/** What the logs show is what the agent may read, so secrets are hidden */
function readLogValue(value: unknown): string | undefined {
  return shorten(redactSensitiveData(value));
}

/**
 * A tool that reads. It must not throw, so that the model can say what went
 * wrong. The page uses the sources, the model doesn't need them twice.
 */
function readTool<Input>(definition: {
  description: string;
  inputSchema: z.ZodType<Input>;
  read: (input: Input) => Promise<ReadResult>;
}) {
  const { description, inputSchema, read } = definition;
  return tool<Input, ReadResult, Record<string, unknown>>({
    description,
    inputSchema,
    execute: async (input) => {
      try {
        return await read(input);
      } catch (error) {
        if (error instanceof ProjectError) {
          return { data: { error: error.message }, sources: [] };
        }
        console.error("[Agent] A tool failed:", error);
        return { data: { error: "This couldn't be loaded" }, sources: [] };
      }
    },
    toModelOutput: ({ output }) => ({
      type: "text",
      value: JSON.stringify(output.data),
    }),
  });
}

function workflowSource(workflow: {
  id: string;
  name: string;
  description: string | null;
  updatedAt: Date | string;
}): AgentSource {
  return {
    cite: `workflow:${workflow.id}`,
    title: workflow.name,
    kind: "Workflow",
    at: new Date(workflow.updatedAt).toISOString(),
    url: `/workflows/${workflow.id}`,
    quote: workflow.description || undefined,
  };
}

/** The run and its workflow, because an answer can be about either */
function runSources(run: Run): AgentSource[] {
  return [
    {
      cite: `run:${run.id}`,
      title: run.workflowName,
      kind: "Run",
      at: run.startedAt.toISOString(),
      // The hash tells runs of 1 workflow apart
      url: `/workflows/${run.workflowId}#run-${run.id}`,
      quote: shorten(run.error, MAX_QUOTE),
    },
    {
      cite: `workflow:${run.workflowId}`,
      title: run.workflowName,
      kind: "Workflow",
      at: run.workflowUpdatedAt.toISOString(),
      url: `/workflows/${run.workflowId}`,
    },
  ];
}

function toRunData({
  completedAt,
  startedAt,
  error,
  workflowUpdatedAt: _workflowUpdatedAt,
  ...run
}: Run) {
  return {
    ...run,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt?.toISOString() ?? null,
    error: shorten(error),
  };
}

function describeStep({ id, data }: WorkflowNode) {
  return {
    id,
    name: data.label || data.config?.actionType || data.type,
    action: data.config?.actionType,
    asksFirst: data.config?.[ASK_FIRST_KEY] === "true",
    // Such as sending an email
    cantBeUndone:
      getActionApproval(data.config?.actionType as string)?.isFinal === true,
    isOff: data.enabled === false,
  };
}

async function readWorkflow(
  userId: string,
  workflowId: string
): Promise<ReadResult> {
  const found = await getAccessibleWorkflow(workflowId, userId);
  if (!found) {
    return { data: { error: "Workflow not found" }, sources: [] };
  }
  const { workflow } = found;
  const nodes = upgradeNodes(workflow.nodes as WorkflowNode[]);
  const trigger = nodes.find(({ data }) => data.type === "trigger");
  return {
    data: {
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      trigger: trigger?.data.config?.triggerType,
      schedule: trigger?.data.config?.scheduleCron,
      inputFields: getWebhookFields(nodes),
      steps: nodes
        .filter(({ data }) => data.type === "action")
        .map(describeStep),
      edges: workflow.edges.map(({ source, target }) => `${source}>${target}`),
    },
    sources: [workflowSource(workflow)],
  };
}

async function readRun(userId: string, runId: string): Promise<ReadResult> {
  const run = await getAgentRun(userId, runId);
  if (!run) {
    return { data: { error: "Run not found" }, sources: [] };
  }
  const { steps, input, ...summary } = run;
  return {
    data: {
      ...toRunData(summary),
      input: readLogValue(input),
      steps: steps.map((step) => ({
        ...step,
        output: readLogValue(step.output),
        error: shorten(step.error),
      })),
    },
    sources: runSources(summary),
  };
}

async function readSavedTickets(
  scope: ProjectScope,
  search: string
): Promise<ReadResult> {
  const words = search.toLowerCase().split(" ").filter(Boolean);
  const [jiraTickets, customTickets] = await Promise.all([
    listJiraTickets(scope, 500),
    listCustomTickets(scope, 500),
  ]);
  const tickets = [
    ...jiraTickets.map((ticket) => ({
      ...ticket,
      key: ticket.ticketKey,
      source: "jira",
      updated: ticket.jiraUpdatedAt.toISOString(),
    })),
    ...customTickets.map((ticket) => ({
      ...ticket,
      projectName: ticket.project.name,
      source: CUSTOM_SOURCE,
      updated: ticket.updated ?? "",
    })),
  ]
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .filter((ticket) => {
      const text = [
        ticket.key,
        ticket.summary,
        ticket.projectName,
        ticket.status,
        ticket.assignee,
        ...ticket.labels,
      ]
        .join(" ")
        .toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .slice(0, MAX_TICKETS);
  return {
    data: tickets.map((ticket) => ({
      key: ticket.key,
      source: ticket.source,
      summary: ticket.summary,
      description: shorten(ticket.description),
      status: ticket.status,
      priority: ticket.priority,
      assignee: ticket.assignee,
      labels: ticket.labels,
      url: ticket.url,
      updatedAt: ticket.updated,
    })),
    sources: tickets.map((ticket) => ({
      cite: `ticket:${ticket.key}`,
      title: `${ticket.key} ${ticket.summary}`,
      kind: "Ticket",
      at: ticket.updated,
      url: ticket.url,
      quote: shorten(ticket.description, MAX_QUOTE),
    })),
  };
}

/** Custom projects, and Jira projects with a linked repository */
async function readProjects(scope: ProjectScope): Promise<ReadResult> {
  const [linked, customProjects] = await Promise.all([
    countRepositories(scope),
    listCustomProjects(scope),
  ]);
  const projects = [
    ...customProjects.map(({ key }) => ({
      site: CUSTOM_SOURCE,
      projectKey: key,
    })),
    ...linked.filter((project) => !isCustomProject(project)),
  ];
  const data = await Promise.all(
    projects.map(async ({ site, projectKey }) => {
      const repositories = await listProjectRepositories(scope, {
        site,
        projectKey,
      });
      return {
        projectKey,
        site,
        repositories: repositories.map(({ info }) => ({
          name: info.fullName,
          url: info.url,
          defaultBranch: info.defaultBranch,
        })),
      };
    })
  );
  return { data, sources: [] };
}

/** The Jira connection of the group that can read the project's site */
export async function findJiraConnection(
  scope: ProjectScope,
  projectKey: string
): Promise<string> {
  const [projects, connections] = await Promise.all([
    countRepositories(scope),
    listProjectConnections(scope, ["jira"]),
  ]);
  const site = projects.find(
    (row) => row.projectKey === projectKey && !isCustomProject(row)
  )?.site;
  if (!site) {
    throw new ProjectError("No project with this key is linked", 404);
  }
  for (const { id } of connections) {
    const host = await getJiraSiteHost(id).catch(() => null);
    if (host === site) {
      return id;
    }
  }
  throw new ProjectError("No Jira connection can read this project", 404);
}

type TicketFilter = { projectKey: string; search: string; includeDone: boolean };

async function findProjectTickets(scope: ProjectScope, filter: TicketFilter) {
  const projectKey = filter.projectKey.toUpperCase();
  const customProject = await getCustomProject(scope, projectKey);
  if (customProject) {
    const tickets = await searchCustomTickets(customProject, {
      ...filter,
      limit: MAX_TICKETS + 1,
    });
    return { tickets, hasMore: false };
  }
  const connectionId = await findJiraConnection(scope, projectKey);
  return await searchTickets(connectionId, projectKey, {
    search: filter.search,
    includeDone: filter.includeDone,
    statuses: null,
    assignee: null,
  });
}

async function readProjectTickets(
  scope: ProjectScope,
  filter: TicketFilter
): Promise<ReadResult> {
  const { tickets, hasMore } = await findProjectTickets(scope, filter);
  const shown = tickets.slice(0, MAX_TICKETS);
  return {
    data: {
      hasMore: hasMore || tickets.length > shown.length,
      tickets: shown.map((ticket) => ({
        ...ticket,
        description: shorten(ticket.description),
      })),
    },
    sources: shown.map((ticket) => ({
      cite: `ticket:${ticket.key}`,
      title: `${ticket.key} ${ticket.summary}`,
      kind: "Ticket",
      at: ticket.updated ?? new Date().toISOString(),
      url: ticket.url,
      quote: shorten(ticket.description, MAX_QUOTE),
    })),
  };
}

/** The tools that read. They see what the person sees in the active group */
export function createServerTools(scope: ProjectScope) {
  const { userId } = scope;
  return {
    list_workflows: readTool({
      description:
        "List the person's workflows with their id, description and latest run",
      inputSchema: z.object({}),
      read: async () => {
        const { workflows } = await getOverview(userId);
        const shown = workflows.slice(0, MAX_WORKFLOWS);
        return {
          data: { total: workflows.length, workflows: shown },
          sources: shown.map(workflowSource),
        };
      },
    }),
    get_workflow: readTool({
      description:
        "Get a workflow's trigger, input fields and steps. asksFirst steps pause the run until a person agrees",
      inputSchema: z.object({ workflowId: z.string() }),
      read: ({ workflowId }) => readWorkflow(userId, workflowId),
    }),
    list_runs: readTool({
      description:
        "List runs of the person's workflows, newest first. Status waiting means that the run is paused until a person agrees",
      inputSchema: z.object({
        workflowId: z.string().optional(),
        status: z
          .enum([
            "pending",
            "running",
            "waiting",
            "success",
            "error",
            "cancelled",
          ])
          .optional(),
        limit: z.number().int().min(1).max(MAX_RUNS).default(10),
      }),
      read: async (filter) => {
        const runs = await listAgentRuns(scope, filter);
        return { data: runs.map(toRunData), sources: runs.flatMap(runSources) };
      },
    }),
    get_run: readTool({
      description:
        "Get one run with the output and error of each step. Use it to explain why a run failed",
      inputSchema: z.object({ runId: z.string() }),
      read: ({ runId }) => readRun(userId, runId),
    }),
    search_saved_tickets: readTool({
      description:
        "Search the Jira tickets that workflows saved and all custom tickets, last changed first. Fast, but only has saved Jira tickets",
      inputSchema: z.object({
        search: z
          .string()
          .describe("Words in the key, title, status, assignee or labels")
          .default(""),
      }),
      read: ({ search }) => readSavedTickets(scope, search),
    }),
    list_projects: readTool({
      description:
        "List the custom projects and linked Jira projects with their repositories, URLs and default branches. Custom projects have the site custom",
      inputSchema: z.object({}),
      read: () => readProjects(scope),
    }),
    search_jira_tickets: readTool({
      description:
        "Search the tickets of 1 project, by words or ticket key. A linked Jira project is searched in Jira itself",
      inputSchema: z.object({
        projectKey: z.string(),
        search: z.string().default(""),
        includeDone: z.boolean().default(false),
      }),
      read: (filter) => readProjectTickets(scope, filter),
    }),
    get_building_rules: readTool({
      description:
        "Get the rules, triggers and actions for making a new workflow with change_workflow",
      inputSchema: z.object({}),
      read: async () => ({ data: getBuildingRules(), sources: [] }),
    }),
    get_onboarding_status: readTool({
      description:
        "Get what a project setup can build on: the services with their connections, what each workflow still needs, and the custom projects. With a project key, also its repositories and saved notes. Call it before setting up a project",
      inputSchema: z.object({
        projectKey: z
          .string()
          .optional()
          .describe("Key of a custom project that exists"),
      }),
      read: async ({ projectKey }) => ({
        data: await readOnboardingStatus(scope, projectKey),
        sources: [],
      }),
    }),
    complete_plan_step: tool({
      description:
        "Tick a step of the plan the person approved. Call it right after each step is done",
      inputSchema: z.object({
        step: z.number().int().min(1).describe("Number of the step, from 1"),
      }),
      execute: ({ step }) => ({ step }),
    }),
  };
}

export type AgentServerTools = ReturnType<typeof createServerTools>;
