import "server-only";

import { createGateway, generateText, Output } from "ai";
import { z } from "zod";
import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessageAsync } from "@/lib/utils";
import {
  getReportable,
  getReportInstructions,
  getReportPrompt,
  type ReportEntry,
  readCommits,
  renderReport,
} from "../commit-report";
import type { AiGatewayCredentials } from "../credentials";

type WriteCommitReportResult =
  | {
      success: true;
      data: {
        document: string;
        period: string;
        commitCount: number;
        repositoryCount: number;
        leftOut: Array<{ title: string; url: string }>;
        warnings: string[];
        model: string;
      };
    }
  | { success: false; error: { message: string } };

export type WriteCommitReportCoreInput = {
  commits: string;
  reportTitle?: string;
  reportAudience?: string;
  reportLength?: string;
  reportModel?: string;
  reportLinks?: string;
  reportAuthors?: string;
  reportLanguage?: string;
  reportInstructions?: string;
};

export type WriteCommitReportInput = StepInput &
  WriteCommitReportCoreInput & {
    integrationId?: string;
  };

const SCHEMA = z.object({
  summary: z.string(),
  entries: z.array(
    z.object({ text: z.string(), sources: z.array(z.string()) })
  ),
});

// About 150,000 tokens, which the offered models can read
const MAX_PROMPT_LENGTH = 600_000;

async function writeCommitReport(
  input: WriteCommitReportCoreInput,
  credentials: AiGatewayCredentials
): Promise<WriteCommitReportResult> {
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
    const list = readCommits(input.commits);
    const reportable = getReportable(list.commits);
    const prompt = getReportPrompt(reportable);
    if (prompt.length > MAX_PROMPT_LENGTH) {
      throw new Error(
        `${reportable.length} commits are too many for one report. Choose a shorter period.`
      );
    }

    const model = input.reportModel || "anthropic/claude-sonnet-5.6";
    let written: { summary: string; entries: ReportEntry[] } = {
      summary: "",
      entries: [],
    };
    if (reportable.length > 0) {
      const { output } = await generateText({
        model: createGateway({ apiKey })(model),
        instructions: getReportInstructions({
          audience: input.reportAudience,
          length: input.reportLength,
          language: input.reportLanguage,
          extra: input.reportInstructions,
        }),
        prompt,
        output: Output.object({ schema: SCHEMA }),
      });
      written = output;
    }

    return {
      success: true,
      data: {
        ...renderReport({
          ...written,
          list,
          title: input.reportTitle,
          hasLinks: input.reportLinks !== "no",
          hasAuthors: input.reportAuthors === "yes",
        }),
        warnings: list.warnings,
        model,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `Could not write the commit report: ${await getErrorMessageAsync(error)}`,
      },
    };
  }
}

export async function writeCommitReportStep(
  input: WriteCommitReportInput
): Promise<WriteCommitReportResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => writeCommitReport(input, credentials));
}
writeCommitReportStep.maxRetries = 0;

export const _integrationType = "ai-gateway";
