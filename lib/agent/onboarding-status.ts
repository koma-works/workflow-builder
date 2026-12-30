import "server-only";

import { desc } from "drizzle-orm";
import { db } from "@/lib/db";
import { getCustomProject, listCustomProjects } from "@/lib/db/custom-projects";
import { workflowListCondition } from "@/lib/db/groups";
import {
  listProjectConnections,
  listProjectRepositories,
  type ProjectScope,
} from "@/lib/db/projects";
import { getAddedFile, listAddedFiles } from "@/lib/db/repository-files";
import { type CustomProject, workflows } from "@/lib/db/schema";
import { CUSTOM_SOURCE } from "@/lib/projects-shared";
import { getWebhookFields, initializesRepository } from "@/lib/ticket-launch";
import type { IntegrationType } from "@/lib/types/integration";
import { upgradeNodes } from "@/lib/upgrade-nodes";
import type { WorkflowNode } from "@/lib/workflow-store";
import { findActionById, getAllIntegrations } from "@/plugins";
import { getNotesFile } from "./onboarding";

const MAX_WORKFLOWS = 50;
const MAX_NOTES = 20_000;
const DATABASE = {
  type: "database" as IntegrationType,
  label: "Database",
  description: "Connect to PostgreSQL databases",
  asksFor: ["Database URL"],
};

/** Every service that can have a connection, and what its form asks for */
function listServices() {
  return [
    ...getAllIntegrations()
      .filter(({ connectionType }) => !connectionType)
      .map(({ type, label, description, formFields }) => ({
        type,
        label,
        description,
        asksFor: formFields.map((field) => field.label),
      })),
    DATABASE,
  ];
}

/** The type of connection that a step needs, if any */
function getNeededService({ data }: WorkflowNode): IntegrationType | undefined {
  if (data.type !== "action" || data.enabled === false) {
    return;
  }
  const actionType = data.config?.actionType as string | undefined;
  return actionType === "Database Query"
    ? DATABASE.type
    : findActionById(actionType)?.connectionType;
}

/** What each workflow of the list needs before it can run */
async function listWorkflowNeeds(
  { userId, activeGroupId }: ProjectScope,
  connected: Set<IntegrationType>
) {
  const rows = await db
    .select({
      id: workflows.id,
      name: workflows.name,
      description: workflows.description,
      nodes: workflows.nodes,
    })
    .from(workflows)
    .where(workflowListCondition(userId, activeGroupId))
    .orderBy(desc(workflows.updatedAt))
    .limit(MAX_WORKFLOWS);
  return rows.map(({ nodes: saved, ...workflow }) => {
    const nodes = upgradeNodes(saved as WorkflowNode[]);
    const services = [
      ...new Set(nodes.flatMap((node) => getNeededService(node) ?? [])),
    ];
    return {
      ...workflow,
      services,
      missingServices: services.filter((type) => !connected.has(type)),
      stepsWithoutConnection: nodes
        .filter(
          (node) => getNeededService(node) && !node.data.config?.integrationId
        )
        .map(({ data }) => data.label || data.config?.actionType),
      inputFields: getWebhookFields(nodes).map(({ name }) => name),
      readsRepository: initializesRepository(nodes),
    };
  });
}

async function readProject(scope: ProjectScope, project: CustomProject) {
  const repositories = await listProjectRepositories(scope, {
    site: CUSTOM_SOURCE,
    projectKey: project.key,
  });
  const notesFile = getNotesFile(project.key);
  return {
    key: project.key,
    name: project.name,
    repositories: await Promise.all(
      repositories.map(async ({ info }) => {
        const files = await listAddedFiles(scope, info);
        const saved = files.find(
          ({ kind, name }) => kind === "file" && name === notesFile
        );
        const file = saved && (await getAddedFile(scope, info, saved.id));
        return {
          name: info.fullName,
          url: info.url,
          defaultBranch: info.defaultBranch,
          filesAndSkills: files.map(({ name }) => name),
          projectNotes: file
            ? Buffer.from(file.contents[0].content, "base64")
                .toString("utf8")
                .slice(0, MAX_NOTES)
            : null,
        };
      })
    ),
  };
}

/**
 * What a project setup can build on: services, connections and the needs of
 * the workflows. Names of connections only, never what is in them.
 */
export async function readOnboardingStatus(
  scope: ProjectScope,
  projectKey: string | undefined
) {
  const services = listServices();
  const [connections, projects, project] = await Promise.all([
    listProjectConnections(
      scope,
      services.map(({ type }) => type)
    ),
    listCustomProjects(scope),
    projectKey
      ? getCustomProject(scope, projectKey.trim().toUpperCase())
      : undefined,
  ]);
  const connected = new Set(connections.map(({ type }) => type));
  return {
    customProjects: projects.map(({ key, name }) => ({ key, name })),
    project: project
      ? await readProject(scope, project)
      : projectKey && "There is no custom project with this key",
    services: services.map((service) => ({
      ...service,
      connections: connections
        .filter(({ type }) => type === service.type)
        .map(({ name }) => name || "Without a name"),
    })),
    workflows: await listWorkflowNeeds(scope, connected),
  };
}
