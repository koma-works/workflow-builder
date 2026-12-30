import { readDiagram } from "@komaworks/diagram-editor/format";
import architecture from "./built-in/architecture.json";
import projectOnboarding from "./built-in/project-onboarding.json";

/**
 * The diagrams on the public Docs pages. To change one, edit a copy under
 * Diagrams, download its JSON and replace the file in built-in/.
 */
export const architectureDiagram = readDiagram(architecture);
export const projectOnboardingDiagram = readDiagram(projectOnboarding);

export const BUILT_IN_DIAGRAMS = [
  { diagram: architectureDiagram, docsPage: "architecture" },
  { diagram: projectOnboardingDiagram, docsPage: "onboarding" },
] as const;
