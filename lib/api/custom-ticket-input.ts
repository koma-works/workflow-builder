import { ProjectError } from "@/lib/projects/project-error";
import {
  type CustomTicketInput,
  isCustomTicketStatus,
} from "@/lib/projects-shared";

const MAX_NAME = 255;
const MAX_DESCRIPTION = 50_000;

/** A name or title: one line that isn't empty */
export function parseName(value: unknown, label: string): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > MAX_NAME) {
    throw new ProjectError(
      `${label} must have 1 to ${MAX_NAME} characters`,
      400
    );
  }
  return name;
}

/** The fields of a custom ticket that the request has */
export async function readTicketInput(
  request: Request
): Promise<Partial<CustomTicketInput>> {
  const body = await request.json().catch(() => null);
  const { title, description, status } = (body ?? {}) as Record<
    string,
    unknown
  >;
  const input: Partial<CustomTicketInput> = {};
  if (title !== undefined) {
    input.title = parseName(title, "The title");
  }
  if (description !== undefined) {
    if (
      typeof description !== "string" ||
      description.length > MAX_DESCRIPTION
    ) {
      throw new ProjectError(
        `The description can have up to ${MAX_DESCRIPTION} characters`,
        400
      );
    }
    input.description = description.trim();
  }
  if (status !== undefined) {
    if (!isCustomTicketStatus(status)) {
      throw new ProjectError("Unknown status", 400);
    }
    input.status = status;
  }
  return input;
}
