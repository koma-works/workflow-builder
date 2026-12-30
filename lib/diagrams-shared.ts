// Shared (client and server) types for saved diagrams
import type { DiagramData } from "@komaworks/diagram-editor/format";

/** Returned when a member tries to change a diagram */
export const DIAGRAM_READ_ONLY_MESSAGE =
  "Members can only view this group's diagrams. Ask a group owner or admin for access.";

export type DiagramSummary = {
  id: string;
  title: string;
  boxCount: number;
  updatedAt: string;
};

export type SavedDiagrams = {
  diagrams: DiagramSummary[];
  /** Whether the user may add diagrams where they are working now */
  canCreate: boolean;
};

export type SavedDiagram = {
  id: string;
  diagram: DiagramData;
  updatedAt: string;
  /** False for group members, who can only look */
  canEdit: boolean;
};
