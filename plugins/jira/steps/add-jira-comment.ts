import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { JiraCredentials } from "../credentials";

type AddJiraCommentResult =
  | {
      success: true;
      data: {
        id: string;
        issueKey: string;
        author?: string;
        created?: string;
        url: string;
      };
    }
  | { success: false; error: { message: string } };

export type AddJiraCommentCoreInput = {
  issueKey: string;
  body: string;
};

export type AddJiraCommentInput = StepInput &
  AddJiraCommentCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: AddJiraCommentCoreInput,
  credentials: JiraCredentials
): Promise<AddJiraCommentResult> {
  type Comment = {
    id: string;
    issueKey: string;
    author?: string;
    created?: string;
    url: string;
  };

  type AdfNode = {
    type: string;
    text?: string;
    attrs?: Record<string, unknown>;
    marks?: AdfNode[];
    content?: AdfNode[];
  };

  const site = credentials.JIRA_SITE_URL;
  const email = credentials.JIRA_EMAIL;
  const token = credentials.JIRA_API_TOKEN;
  if (!(site && email && token)) {
    return {
      success: false,
      error: {
        message:
          "JIRA_SITE_URL, JIRA_EMAIL and JIRA_API_TOKEN must be configured. Please add them in Project Integrations.",
      },
    };
  }

  const trimmed = site.trim().replace(/\/+$/, "");
  let baseUrl = trimmed;
  if (!trimmed.startsWith("http")) {
    baseUrl = trimmed.includes(".")
      ? `https://${trimmed}`
      : `https://${trimmed}.atlassian.net`;
  }
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Basic ${btoa(`${email}:${token}`)}`,
  };

  const readError = async (response: Response) => {
    const errorData = (await response.json().catch(() => ({}))) as {
      errorMessages?: string[];
      errors?: Record<string, string>;
    };
    const messages = [
      ...(errorData.errorMessages ?? []),
      ...Object.entries(errorData.errors ?? {}).map(
        ([field, message]) => `${field}: ${message}`
      ),
    ];
    return messages.join("; ") || `HTTP ${response.status}`;
  };

  // Jira Cloud v3 expects Atlassian Document Format, so convert the common
  // Markdown: headings, lists, checklists, code, bold and links
  const inlinePattern =
    /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]*[^\s<>().,;:!?])/;
  const toInline = (text: string, marks: AdfNode[] = []): AdfNode[] =>
    text
      .split(inlinePattern)
      .filter(Boolean)
      .flatMap((part) => {
        if (/^`[^`]+`$/.test(part)) {
          return [
            { type: "text", text: part.slice(1, -1), marks: [{ type: "code" }] },
          ];
        }
        if (/^\*\*[^*]+\*\*$/.test(part)) {
          return toInline(part.slice(2, -2), [{ type: "strong" }]);
        }
        const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        const href = link?.[2] ?? (/^https?:\/\/\S+$/.test(part) ? part : "");
        const allMarks = href
          ? [...marks, { type: "link", attrs: { href } }]
          : marks;
        return [
          {
            type: "text",
            text: link?.[1] ?? part,
            ...(allMarks.length > 0 && { marks: allMarks }),
          },
        ];
      });

  const toAdf = (text: string, useCheckboxes: boolean) => {
    const content: AdfNode[] = [];
    let paragraph: AdfNode | undefined;
    let code: { language: string; lines: string[] } | undefined;

    const addListItem = (list: AdfNode, item: AdfNode) => {
      const previous = content.at(-1);
      if (previous?.type === list.type) {
        previous.content?.push(item);
      } else {
        content.push({ ...list, content: [item] });
      }
    };
    const listItem = (children: AdfNode[]) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: children }],
    });
    const endCode = () => {
      if (code) {
        const value = code.lines.join("\n");
        content.push({
          type: "codeBlock",
          ...(code.language && { attrs: { language: code.language } }),
          ...(value && { content: [{ type: "text", text: value }] }),
        });
        code = undefined;
      }
    };

    for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
      const fence = line.match(/^\s*```(\S*)\s*$/);
      if (code) {
        if (fence) {
          endCode();
        } else {
          code.lines.push(line);
        }
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(\S.*)$/);
      const task = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(\S.*)$/);
      const bullet = line.match(/^\s*[-*]\s+(\S.*)$/);
      const numbered = line.match(/^\s*(\d{1,9})[.)]\s+(\S.*)$/);
      if (!(fence || heading || bullet || numbered) && line.trim()) {
        if (paragraph) {
          paragraph.content?.push({ type: "hardBreak" }, ...toInline(line));
        } else {
          paragraph = { type: "paragraph", content: toInline(line) };
          content.push(paragraph);
        }
        continue;
      }

      paragraph = undefined;
      if (fence) {
        code = { language: fence[1], lines: [] };
      } else if (heading) {
        content.push({
          type: "heading",
          attrs: { level: heading[1].length },
          content: toInline(heading[2]),
        });
      } else if (task && useCheckboxes) {
        addListItem(
          { type: "taskList", attrs: { localId: crypto.randomUUID() } },
          {
            type: "taskItem",
            attrs: {
              localId: crypto.randomUUID(),
              state: task[1] === " " ? "TODO" : "DONE",
            },
            content: toInline(task[2]),
          }
        );
      } else if (bullet) {
        addListItem({ type: "bulletList" }, listItem(toInline(bullet[1])));
      } else if (numbered) {
        addListItem(
          { type: "orderedList", attrs: { order: Number(numbered[1]) } },
          listItem(toInline(numbered[2]))
        );
      }
    }
    endCode();

    return { type: "doc", version: 1, content };
  };

  try {
    if (!input.body?.trim()) {
      return { success: false, error: { message: "Comment text is required" } };
    }

    const issueKey = input.issueKey.trim();
    const postComment = (useCheckboxes: boolean) =>
      fetch(
        `${baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ body: toAdf(input.body, useCheckboxes) }),
        }
      );

    let response = await postComment(true);
    // Jira's API documentation doesn't list checkboxes, so fall back to bullets
    if (response.status === 400 && /^\s*[-*]\s+\[[ xX]\]\s/m.test(input.body)) {
      response = await postComment(false);
    }

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const comment = (await response.json()) as {
      id: string;
      author?: { displayName?: string };
      created?: string;
    };

    return {
      success: true,
      data: {
        id: comment.id,
        issueKey,
        author: comment.author?.displayName,
        created: comment.created,
        url: `${baseUrl}/browse/${issueKey}?focusedCommentId=${comment.id}`,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to add comment: ${getErrorMessage(error)}` },
    };
  }
}

export async function addJiraCommentStep(
  input: AddJiraCommentInput
): Promise<AddJiraCommentResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
addJiraCommentStep.maxRetries = 0;

export const _integrationType = "jira";
