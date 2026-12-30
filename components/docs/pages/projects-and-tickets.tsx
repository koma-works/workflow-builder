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
          <AppLink href="/projects">Projects</AppLink> lists your group's custom
          projects and its Jira projects. A project page has its tickets, the
          pull requests of its linked repositories, and the repositories
          themselves.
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
          <li>
            <strong>Sync</strong> gets the newest title, description, labels and
            status from Jira right away. A ticket that lost its label is updated
            but stays until Jira reports its next change.
          </li>
        </Bullets>
      </Section>

      <Section title="Work that isn't in Jira">
        <p>
          Choose <strong>New project</strong> on the Projects page to make a
          custom project. It has its own tickets, and you link repositories to
          it like to a Jira project. Its tickets are also on the Tickets page,
          marked Custom.
        </p>
        <Bullets>
          <li>
            Start and Validate work the same, but steps that read or change Jira
            fail for a custom ticket. Use the ticket's title and description
            from the trigger instead.
          </li>
          <li>
            The step <strong>Update Ticket</strong> sets the status of a custom
            ticket and adds a comment. Give it the trigger's{" "}
            <Code>ticket_url</Code>.
          </li>
          <li>
            For a workflow that handles both, add the field{" "}
            <Code>ticket_source</Code> to the trigger. It is <Code>jira</Code>{" "}
            or <Code>custom</Code>, and a Condition can check it.
          </li>
        </Bullets>
      </Section>

      <Section title="Write a changelog">
        <p>
          Choose <strong>Write changelog</strong> on the page of a Jira project
          and pick two dates. It joins three things: tickets that were finished,
          pull requests that were merged, and commits on the main branch. A
          ticket and its pull requests and commits become one entry when they
          mention the ticket's key, such as <Code>SHOP-12</Code>.
        </p>
        <Bullets>
          <li>
            The first time, this adds the workflow{" "}
            <strong>Write changelog</strong>. It needs a Jira, a Bitbucket and
            an AI Gateway connection. The changelog is in the{" "}
            <strong>Runs</strong> tab of the workflow, where you can copy or
            download it.
          </li>
          <li>
            It is written for people who use the software. For a technical one,
            change <strong>Written for</strong> in its WriteChangelog step.
          </li>
          <li>
            Changes that were left out are listed below the changelog, so check
            them before you publish it. Nothing is published for you. To send it
            somewhere, add a step such as Create Page after it.
          </li>
          <li>Repositories on GitHub are not included yet.</li>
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
