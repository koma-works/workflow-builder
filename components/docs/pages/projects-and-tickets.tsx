import { EXAMPLE_LABEL } from "@/lib/workflow-examples";
import {
  AppLink,
  Bullets,
  Code,
  DocsLink,
  DocsPage,
  Section,
  Steps,
} from "../prose";

export function ProjectsAndTicketsPage() {
  return (
    <DocsPage slug="projects-and-tickets">
      <Section title="Projects">
        <p>
          <AppLink href="/projects">Projects</AppLink> lists the Jira projects
          that your group's Jira connection can see. A project page has its
          tickets, the pull requests of its linked repositories, and the
          repositories themselves.
        </p>
        <Bullets>
          <li>
            <strong>Start</strong> next to a ticket starts a workflow for it.
            Workflows with a webhook trigger are offered, and the ticket and
            repository are filled in.
          </li>
          <li>
            <strong>Start workflow</strong> at the top starts one for the whole
            project, such as a status report.
          </li>
          <li>
            Linking the first repository is described in{" "}
            <DocsLink to="onboarding">Project onboarding</DocsLink>.
          </li>
        </Bullets>
      </Section>

      <Section title="Tickets">
        <p>
          <AppLink href="/tickets">Tickets</AppLink> shows only tickets that
          were marked for agents. In the example workflow the mark is the Jira
          label <Code>{EXAMPLE_LABEL}</Code>.
        </p>
        <Bullets>
          <li>
            A ticket shows up when it changes in Jira while it has the label,
            and is updated with each later change.
          </li>
          <li>
            When the label is removed, the ticket leaves the page. Nothing
            changes in Jira.
          </li>
          <li>
            To use another label, change it in both the HasLabel and the NoLabel
            step of the workflow Track Jira tickets.
          </li>
          <li>
            A group sees a ticket only while its Jira connection can open it.
          </li>
        </Bullets>
      </Section>

      <Section title="From ticket to pull request">
        <p>
          Owners and admins of the group see the Validate and Start buttons.
          Members can follow the progress.
        </p>
        <Steps>
          <li>
            Choose <strong>Validate</strong> next to the ticket and pick the
            repository. An agent compares the ticket with the code.
          </li>
          <li>
            Read the comment it leaves in Jira. It is either a list of business
            questions or a plan.
          </li>
          <li>
            Answer the questions in the ticket's comments and validate again.
            Nothing restarts by itself. The agent reads the answers and doesn't
            ask the same thing twice.
          </li>
          <li>
            When the ticket is ready, open its project and choose{" "}
            <strong>Start</strong> to run a workflow that builds the change.
          </li>
          <li>
            Review the pull request and the test comments in it, then merge it
            yourself.
          </li>
        </Steps>
      </Section>

      <Section title="Tickets that work well">
        <Bullets>
          <li>Say who needs the change and why.</li>
          <li>
            List acceptance criteria that can be checked one by one, such as
            "The Export button is disabled when there are no orders".
          </li>
          <li>Say what is out of scope.</li>
          <li>
            Describe how to run and test the project in its README. The testing
            agent has no access to your services or secrets.
          </li>
        </Bullets>
      </Section>
    </DocsPage>
  );
}
