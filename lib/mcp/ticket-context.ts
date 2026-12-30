import "server-only";

import { findJiraConnection } from "@/lib/agent/server-tools";
import {
  getCustomProject,
  getCustomTicket,
  searchCustomTickets,
} from "@/lib/db/custom-projects";
import {
  countRepositories,
  listProjectRepositories,
  type ProjectRef,
  type ProjectScope,
} from "@/lib/db/projects";
import { listAddedFiles } from "@/lib/db/repository-files";
import { listJiraTickets } from "@/lib/db/tickets";
import { getJiraSiteHost } from "@/lib/projects/jira";
import { getRepositoryKnowledge } from "@/lib/projects/knowledge";
import { ProjectError } from "@/lib/projects/project-error";
import {
  CUSTOM_SOURCE,
  type ProjectRepositoryInfo,
  repositoryUrl,
} from "@/lib/projects-shared";
import { getKnowledgePath } from "@/plugins/coding-agents/knowledge";
import { getJiraIssueStep } from "@/plugins/jira/steps/get-jira-issue";

const TICKET_KEY = /^([A-Z][A-Z0-9_]*)-\d{1,9}$/;
/** What an AI app reads in one go. The rest is read with an offset */
const MAX_KNOWLEDGE = 40_000;
const MAX_SAVED_TICKETS = 500;

type FoundTicket = { ticket: unknown; project: ProjectRef };

/** The connection that reads the ticket: of its project, or that saved it */
async function findTicketConnection(
  scope: ProjectScope,
  projectKey: string,
  ticketKey: string
): Promise<string> {
  try {
    return await findJiraConnection(scope, projectKey);
  } catch (error) {
    const saved = await listJiraTickets(scope, MAX_SAVED_TICKETS);
    const found = saved.find((ticket) => ticket.ticketKey === ticketKey);
    if (!found) {
      throw error;
    }
    return found.integrationId;
  }
}

type JiraText = {
  type?: string;
  text?: string;
  attrs?: { text?: string };
  content?: JiraText[];
};

const JIRA_BLOCKS = ["paragraph", "heading", "listItem", "codeBlock"];

function readJiraText(node: JiraText | undefined): string {
  if (!node) {
    return "";
  }
  if (node.type === "hardBreak") {
    return "\n";
  }
  const text =
    node.text ??
    node.attrs?.text ??
    (node.content ?? []).map(readJiraText).join("");
  return JIRA_BLOCKS.includes(node.type ?? "") ? `${text}\n` : text;
}

/** The step returns Jira's answer as it is, with addresses of people in it */
function readJiraComments(answer: unknown) {
  const { comments } = (answer ?? {}) as {
    comments?: {
      author?: { displayName?: string };
      body?: JiraText;
      created?: string;
    }[];
  };
  return (comments ?? []).map(({ author, body, created }) => ({
    author: author?.displayName,
    body: readJiraText(body).trim(),
    createdAt: created,
  }));
}

async function findTicket(
  scope: ProjectScope,
  ticketKey: string
): Promise<FoundTicket> {
  const projectKey = TICKET_KEY.exec(ticketKey)?.[1];
  if (!projectKey) {
    throw new ProjectError("A ticket key looks like PROJ-123", 400);
  }
  const customProject = await getCustomProject(scope, projectKey);
  if (customProject) {
    const [found] = await searchCustomTickets(customProject, {
      search: ticketKey,
      includeDone: true,
      limit: 1,
    });
    const details =
      found &&
      (await getCustomTicket(scope, found.url.split("/").at(-1) ?? ""));
    if (!details) {
      throw new ProjectError("Ticket not found", 404);
    }
    return {
      ticket: { ...details.ticket, comments: details.comments },
      project: { site: CUSTOM_SOURCE, projectKey },
    };
  }
  const integrationId = await findTicketConnection(
    scope,
    projectKey,
    ticketKey
  );
  const result = await getJiraIssueStep({ issueKey: ticketKey, integrationId });
  if (!result.success) {
    throw new ProjectError(result.error.message);
  }
  const { comments, assigneeAccountId, hasLabels, ...ticket } = result.data;
  return {
    ticket: { ...ticket, comments: readJiraComments(comments) },
    project: { site: await getJiraSiteHost(integrationId), projectKey },
  };
}

function cutKnowledge(document: string, offset: number, length: number) {
  const end = offset + length;
  return {
    document: document.slice(offset, end),
    ...(end < document.length && { isCut: true, nextOffset: end }),
  };
}

/** What was saved about a repository, from a position in the document */
export async function readKnowledge(
  scope: ProjectScope,
  url: string,
  offset = 0,
  length = MAX_KNOWLEDGE
) {
  const knowledge = await getRepositoryKnowledge(scope, url);
  return knowledge
    ? { ...knowledge, ...cutKnowledge(knowledge.document, offset, length) }
    : null;
}

async function readRepository(
  scope: ProjectScope,
  repository: ProjectRepositoryInfo,
  maxKnowledge: number
) {
  const [knowledge, filesAndSkills] = await Promise.all([
    readKnowledge(scope, repository.url, 0, maxKnowledge).catch((error) => {
      // The ticket is useful without it
      if (error instanceof ProjectError) {
        return { error: error.message };
      }
      throw error;
    }),
    listAddedFiles(scope, repository),
  ]);
  return {
    url: repository.url,
    defaultBranch: repository.defaultBranch,
    knowledge,
    filesAndSkills,
  };
}

/** A ticket with all that is known about the repositories of its project */
export async function readTicketContext(scope: ProjectScope, key: string) {
  const { ticket, project } = await findTicket(scope, key.trim().toUpperCase());
  const repositories = await listProjectRepositories(scope, project);
  const maxKnowledge = Math.floor(
    MAX_KNOWLEDGE / Math.max(repositories.length, 1)
  );
  return {
    ticket,
    repositories: await Promise.all(
      repositories.map(({ info }) => readRepository(scope, info, maxKnowledge))
    ),
  };
}

/**
 * A repository that is linked to a project where the person is working. Others
 * are refused, because the knowledge drive can hold those of other groups.
 */
export async function requireLinkedRepository(
  scope: ProjectScope,
  url: string
): Promise<ProjectRepositoryInfo> {
  const path = getKnowledgePath(url);
  const projects = path ? await countRepositories(scope) : [];
  const repositories = await Promise.all(
    projects.map((project) => listProjectRepositories(scope, project))
  );
  const found = repositories
    .flat()
    .find(
      ({ info }) =>
        getKnowledgePath(repositoryUrl(info.provider, info.fullName)) === path
    );
  if (!found) {
    throw new ProjectError(
      "This repository is not linked to a project of the current group",
      404
    );
  }
  return found.info;
}
