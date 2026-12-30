import {
  AppLink,
  Bullets,
  DocsLink,
  DocsPage,
  DocsTable,
  Section,
  Steps,
} from "../prose";

export function StartPage() {
  return (
    <DocsPage slug="">
      <Section title="What this app does">
        <p>
          You build workflows here by connecting steps on a canvas. A workflow
          can read a Jira ticket, have an AI agent work on the code, open a pull
          request, or post a message to the team. You start it yourself, or
          another system starts it.
        </p>
        <p>
          The main use is the path from a Jira ticket to a tested pull request.
          The chart in <DocsLink to="architecture">Architecture</DocsLink> shows
          all of it.
        </p>
      </Section>

      <Section title="Where things are">
        <DocsTable
          head={["Place", "What you do there"]}
          rows={[
            {
              id: "workflows",
              cells: [
                <AppLink href="/" key="link">
                  Workflows
                </AppLink>,
                "See your group's workflows, which ones are running, and how the last run ended.",
              ],
            },
            {
              id: "projects",
              cells: [
                <AppLink href="/projects" key="link">
                  Projects
                </AppLink>,
                "See Jira and custom projects with their tickets and pull requests, link repositories, and start work.",
              ],
            },
            {
              id: "tickets",
              cells: [
                <AppLink href="/tickets" key="link">
                  Tickets
                </AppLink>,
                "See custom tickets and the Jira tickets that are marked for agents, and have one checked before work starts.",
              ],
            },
            {
              id: "diagrams",
              cells: [
                <AppLink href="/diagrams" key="link">
                  Diagrams
                </AppLink>,
                "Draw diagrams like the ones in these docs, on a canvas or as JSON.",
              ],
            },
            {
              id: "agent",
              cells: [
                "Agent button",
                "Ask about runs and tickets, or have a workflow built, from any page.",
              ],
            },
            {
              id: "menu",
              cells: [
                "User menu, top right",
                "Switch group, and open Connections, Connected Apps, Groups, API Keys and the theme.",
              ],
            },
          ]}
        />
      </Section>

      <Section title="First steps in a new group">
        <Steps>
          <li>
            Open <strong>Groups</strong> in the user menu, create a group and
            send its invite link to your team. See{" "}
            <DocsLink to="groups">Groups and roles</DocsLink>.
          </li>
          <li>
            Add the Jira, Bitbucket or GitHub, and AI Gateway{" "}
            <DocsLink to="connections">connections</DocsLink>, and make them
            belong to the group.
          </li>
          <li>
            Link a repository to a project, so that agents can read its code.
            See <DocsLink to="onboarding">Project onboarding</DocsLink>.
          </li>
          <li>
            Add the example workflows on the Tickets page, or build your own.
            See <DocsLink to="workflows">Workflows</DocsLink>.
          </li>
        </Steps>
      </Section>

      <Section title="If you were invited to a group">
        <Bullets>
          <li>
            The group you are working in is shown by its logo at the top right.
            Lists show only what belongs to that group, so switch there if
            something is missing.
          </li>
          <li>
            New people join as members. Members can see workflows and their
            runs, but not change or start them. The table in{" "}
            <DocsLink to="groups">Groups and roles</DocsLink> has the details.
          </li>
        </Bullets>
      </Section>
    </DocsPage>
  );
}
