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
            To read the notes yourself, use the book button next to the
            repository. Everyone in the group can. Notes can't be edited there.
          </li>
          <li>
            Notes are not updated by themselves. After larger changes, open them
            and choose <strong>Read the code again</strong>. This needs an owner
            or admin.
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
      </Section>

      <Section title="Add your own files and skills">
        <p>
          Open the notes of a repository and choose{" "}
          <strong>Files and skills</strong> to give agents what the code doesn't
          say, such as a style guide, an API description or a design. Owners and
          admins add them, everyone in the group can read them.
        </p>
        <Bullets>
          <li>
            Files are for reading. Ticket reviews and the agents that build,
            test and fix get them.
          </li>
          <li>
            A skill tells an agent how to do something, for example how to write
            a migration in this project. Write one in the app, or upload a{" "}
            <Code>SKILL.md</Code> or a .zip or .skill file with one. The agents
            that build, test and fix use skills. Ticket reviews don't.
          </li>
          <li>
            They belong to your group. Another group that links the same
            repository doesn't see or use them.
          </li>
          <li>Reading the code again doesn't change them.</li>
          <li>
            Don't add passwords or keys. Agents can read everything here, and a
            skill can make them run commands, so only upload skills you trust.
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
