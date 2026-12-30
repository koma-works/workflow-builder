import { projectOnboardingDiagram } from "@/components/diagrams/built-in-diagrams";
import { EXAMPLE_LABEL } from "@/lib/workflow-examples";
import { DiagramFigure } from "../diagram-figure";
import {
  AppLink,
  Bullets,
  Code,
  DocsLink,
  DocsPage,
  Section,
  Steps,
} from "../prose";

export function OnboardingPage() {
  return (
    <DocsPage slug="onboarding">
      <DiagramFigure diagram={projectOnboardingDiagram} />

      <Section title="Set up a project">
        <p>
          An owner or admin of the group does this. When a member links a
          repository, it is linked, but reading its code doesn't start.
        </p>
        <Steps>
          <li>
            Under <strong>Connections</strong> in the user menu, add Jira,
            Bitbucket or GitHub, and AI Gateway. Fill in all fields of the AI
            Gateway connection, because the agents need the Vercel and Git
            values too.
          </li>
          <li>
            Open <AppLink href="/projects">Projects</AppLink> and choose the
            project. Jira projects come straight from Jira, so there is nothing
            to create. For work that isn't in Jira, choose{" "}
            <strong>New project</strong>.
          </li>
          <li>
            If you see <strong>Add workflow</strong> below the repositories,
            choose it. It adds the workflow named Initialize project.
          </li>
          <li>
            Choose <strong>Link</strong> and pick a repository. An agent reads
            the code and saves notes about it. Its progress is shown in the
            repository list.
          </li>
          <li>
            Open <AppLink href="/tickets">Tickets</AppLink> and choose{" "}
            <strong>Add example workflows</strong>, if your group doesn't have
            them yet.
          </li>
          <li>
            Choose <strong>Connect Jira</strong> on the same page and copy the
            values into a Jira automation rule. Each Jira site needs this once,
            for all groups.
          </li>
          <li>
            Add the label <Code>{EXAMPLE_LABEL}</Code> in Jira to a ticket that
            agents may work on.
          </li>
        </Steps>
      </Section>

      <Section title="About the saved notes">
        <Bullets>
          <li>
            Ticket reviews and coding agents start with the notes, so they know
            their way around the code.
          </li>
          <li>
            Notes are not updated by themselves. After larger changes, use the
            book button next to the repository to read the code again.
          </li>
          <li>
            The notes are found only by steps whose AI Gateway connection uses
            the same Vercel project as the one that saved them.
          </li>
          <li>
            Reviews also read the repository's <Code>docs</Code> folder.
            Business rules, terms and a short map of the screens there make the
            questions better.
          </li>
        </Bullets>
        <p>
          What happens to a labeled ticket next is described in{" "}
          <DocsLink to="projects-and-tickets">Projects and tickets</DocsLink>.
        </p>
      </Section>
    </DocsPage>
  );
}
