import { softwareFactoryDiagram } from "@/components/architecture-diagram/software-factory";
import { DiagramFigure } from "../diagram-figure";
import { Bullets, DocsLink, DocsPage, Section, Steps } from "../prose";

export function ArchitecturePage() {
  return (
    <DocsPage slug="architecture">
      <DiagramFigure diagram={softwareFactoryDiagram} />

      <Section title="The same path in words">
        <Steps>
          <li>
            Someone creates or changes a ticket in Jira. A Jira automation rule
            tells this app about it.
          </li>
          <li>
            The tracking workflow of each group saves the ticket if it has the
            right label. It then shows up on the Tickets page.
          </li>
          <li>
            A person starts the review. An agent reads the ticket and the code,
            and comments its open business questions, or a plan, in Jira.
          </li>
          <li>
            When the ticket is ready, a coding agent makes the change on a new
            branch, and the workflow opens a pull request.
          </li>
          <li>
            A testing agent tries the change and comments what it found. The
            coding agent fixes the problems and testing runs again, for 3 rounds
            by default.
          </li>
          <li>A developer reviews the pull request and merges it.</li>
        </Steps>
      </Section>

      <Section title="What people decide">
        <Bullets>
          <li>Which tickets get the label.</li>
          <li>When a review or a build starts.</li>
          <li>The answers to the business questions, in the ticket.</li>
          <li>
            Whether the pull request is merged. The ticket workflow never merges
            by itself, and passing the agent's tests is not an approval.
          </li>
        </Bullets>
      </Section>

      <Section title="Good to know">
        <Bullets>
          <li>
            Each agent works in its own temporary sandbox with a fresh copy of
            the repository. Your tokens are not passed to the agent.
          </li>
          <li>
            Ticket text and comments reach the agent, so anyone who can write in
            the ticket can influence what it does. Read the pull request before
            you merge it.
          </li>
          <li>
            Every run costs AI use and sandbox time, paid through the group's AI
            Gateway connection.
          </li>
          <li>
            To set this up for a project, follow{" "}
            <DocsLink to="onboarding">Project onboarding</DocsLink>.
          </li>
        </Bullets>
      </Section>
    </DocsPage>
  );
}
