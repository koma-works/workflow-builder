import "server-only";

import { createGateway, generateText, Output } from "ai";
import { z } from "zod";
import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessageAsync } from "@/lib/utils";
import {
  CHANGELOG_CATEGORIES,
  type ChangelogEntry,
  getChangelogInstructions,
  getChangelogPrompt,
  joinChanges,
  readGaps,
  readList,
  renderChangelog,
} from "../changelog";
import type { AiGatewayCredentials } from "../credentials";

type WriteChangelogResult =
  | {
      success: true;
      data: {
        document: string;
        version: string;
        changeCount: number;
        entryCount: number;
        leftOut: Array<{ title: string; url: string }>;
        warnings: string[];
        model: string;
      };
    }
  | { success: false; error: { message: string } };

export type WriteChangelogCoreInput = {
  tickets?: string;
  pullRequests?: string;
  commits?: string;
  version?: string;
  since?: string;
  until?: string;
  audience?: string;
  changelogModel?: string;
  changelogLinks?: string;
  changelogLanguage?: string;
  changelogInstructions?: string;
  gaps?: string;
};

export type WriteChangelogInput = StepInput &
  WriteChangelogCoreInput & {
    integrationId?: string;
  };

const SCHEMA = z.object({
  summary: z.string(),
  entries: z.array(
    z.object({
      category: z.enum(CHANGELOG_CATEGORIES),
      text: z.string(),
      sources: z.array(z.string()),
    })
  ),
});

// About 150,000 tokens, which the offered models can read
const MAX_PROMPT_LENGTH = 600_000;

async function writeChangelog(
  input: WriteChangelogCoreInput,
  credentials: AiGatewayCredentials
): Promise<WriteChangelogResult> {
  const apiKey = credentials.AI_GATEWAY_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error: {
        message:
          "AI_GATEWAY_API_KEY is not configured. Please add it in Project Integrations.",
      },
    };
  }

  try {
    if (!(input.tickets || input.pullRequests || input.commits)) {
      throw new Error(
        "Choose tickets, pull requests or commits to write about"
      );
    }
    const changes = joinChanges({
      tickets: readList("Tickets", input.tickets),
      pullRequests: readList("Pull Requests", input.pullRequests),
      commits: readList("Commits", input.commits),
    });
    const prompt = getChangelogPrompt(changes);
    if (prompt.length > MAX_PROMPT_LENGTH) {
      throw new Error(
        `${changes.length} changes are too many for one changelog. Choose a shorter period.`
      );
    }

    const model = input.changelogModel || "anthropic/claude-sonnet-5.6";
    let written: { summary: string; entries: ChangelogEntry[] } = {
      summary: "",
      entries: [],
    };
    if (changes.length > 0) {
      const { output } = await generateText({
        model: createGateway({ apiKey })(model),
        instructions: getChangelogInstructions({
          audience: input.audience,
          language: input.changelogLanguage,
          extra: input.changelogInstructions,
        }),
        prompt,
        output: Output.object({ schema: SCHEMA }),
      });
      written = output;
    }

    const result = renderChangelog({
      ...written,
      changes,
      version: input.version,
      since: input.since,
      until: input.until,
      hasLinks: input.changelogLinks !== "no",
    });
    return {
      success: true,
      data: {
        ...result,
        version: input.version?.trim() ?? "",
        changeCount: changes.length,
        warnings: readGaps(input.gaps),
        model,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `Could not write the changelog: ${await getErrorMessageAsync(error)}`,
      },
    };
  }
}

export async function writeChangelogStep(
  input: WriteChangelogInput
): Promise<WriteChangelogResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => writeChangelog(input, credentials));
}
writeChangelogStep.maxRetries = 0;

export const _integrationType = "ai-gateway";
