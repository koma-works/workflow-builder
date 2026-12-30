/**
 * Executable step function for the Save Diagram action
 */
import "server-only";

import { parseDiagramText } from "@komaworks/diagram-editor/format";
import { createDiagramFromRun } from "../db/diagrams";
import { getErrorMessage } from "../utils";
import { type StepInput, withStepLogging } from "./step-handler";

type SaveDiagramResult =
  | { success: true; data: { id: string; title: string; url: string } }
  | { success: false; error: { message: string } };

export type SaveDiagramInput = StepInput & {
  /** JSON in the format of the diagram editor */
  diagramJson?: string;
};

async function saveDiagram({
  diagramJson,
  _context,
}: SaveDiagramInput): Promise<SaveDiagramResult> {
  const fail = (message: string) => ({
    success: false as const,
    error: { message },
  });
  if (!diagramJson?.trim()) {
    return fail(
      "Choose the diagram to save, such as the diagram of Draw Architecture"
    );
  }
  if (!_context?.executionId) {
    return fail("This step only works in a run of a saved workflow");
  }
  const result = parseDiagramText(diagramJson);
  if (!result.ok) {
    return fail(
      `This is not a diagram: ${result.errors.slice(0, 3).join(". ")}`
    );
  }
  try {
    const { id } = await createDiagramFromRun(
      _context.executionId,
      result.diagram
    );
    return {
      success: true,
      data: { id, title: result.diagram.title, url: `/diagrams/${id}` },
    };
  } catch (error) {
    return fail(getErrorMessage(error));
  }
}

// biome-ignore lint/suspicious/useAwait: workflow "use step" requires async
export async function saveDiagramStep(
  input: SaveDiagramInput
): Promise<SaveDiagramResult> {
  "use step";
  return withStepLogging(input, () => saveDiagram(input));
}
// A retry could save it twice
saveDiagramStep.maxRetries = 0;
