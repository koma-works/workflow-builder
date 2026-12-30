import {
  AppLink,
  Bullets,
  Code,
  DocsLink,
  DocsPage,
  DocsTable,
  Note,
  Section,
} from "../prose";

const REFERENCE_EXAMPLE = "{{@nodeId:Label.field}}";
const MAPPER_EXAMPLE =
  "- {{item.key}}: {{item.summary}} ({{item.assignee || Unassigned}})";

export function WorkflowsPage() {
  return (
    <DocsPage slug="workflows">
      <Section title="How a workflow runs">
        <p>
          In a group, owners and admins build and run workflows. Members can
          open them and follow their runs. See{" "}
          <DocsLink to="groups">Groups and roles</DocsLink>.
        </p>
        <p>
          A workflow is a trigger followed by steps. When a step succeeds, every
          step connected after it runs. Steps on separate branches run at the
          same time. If a step fails, the steps after it don't run.
        </p>
        <Note>
          A step with several incoming connections runs once, when the first of
          them is done. It doesn't wait for the others.
        </Note>
      </Section>

      <Section title="Triggers">
        <DocsTable
          head={["Trigger", "Starts when"]}
          rows={[
            { id: "manual", cells: ["Manual", "Someone presses Run."] },
            {
              id: "webhook",
              cells: [
                "Webhook",
                "Another system calls the workflow's address with an API key, or someone starts it from a project or ticket.",
              ],
            },
            {
              id: "schedule",
              cells: [
                "Schedule",
                "Only in exported code. This app saves the schedule but doesn't run it.",
              ],
            },
          ]}
        />
      </Section>

      <Section title="Built-in steps">
        <DocsTable
          head={["Step", "What it does"]}
          rows={[
            { id: "http", cells: ["HTTP Request", "Calls any web address."] },
            {
              id: "database",
              cells: [
                "Database Query",
                "Runs SQL on a Postgres database you connect.",
              ],
            },
            {
              id: "condition",
              cells: [
                "Condition",
                "Lets the run go on only when something is true. For both outcomes, add two Conditions with opposite expressions.",
              ],
            },
            {
              id: "mapper",
              cells: [
                "Data Mapper",
                "Turns each item of a list into a line of text or a new object.",
              ],
            },
            {
              id: "update-ticket",
              cells: [
                "Update Ticket",
                "Sets the status of a custom ticket or adds a comment to it.",
              ],
            },
            {
              id: "save-diagram",
              cells: [
                "Save Diagram",
                "Adds a diagram from an earlier step to the Diagrams page.",
              ],
            },
          ]}
        />
        <p>
          All other steps come from services. They are listed in{" "}
          <DocsLink to="connections">Connections</DocsLink>.
        </p>
      </Section>

      <Section title="Use data from earlier steps">
        <p>
          Type <Code>@</Code> in a field and pick a value from the menu. It is
          stored as <Code>{REFERENCE_EXAMPLE}</Code>. Typing a step's name in
          brackets yourself doesn't work, so always use the menu.
        </p>
        <p>
          In a Data Mapper, pick the list with <Code>@</Code> and write a
          template for one item. The part after <Code>||</Code> is used when the
          field is empty:
        </p>
        <p>
          <Code>{MAPPER_EXAMPLE}</Code>
        </p>
      </Section>

      <Section title="Try one step">
        <p>
          Right-click a step and choose <strong>Run Only This Step</strong>. You
          fill in the values it would get from earlier steps. The step runs for
          real, for example it sends the message, but nothing after it starts.
        </p>
      </Section>

      <Section title="Ask before a step">
        <p>
          Steps that can't be undone, such as sending an email or merging a pull
          request, have the setting <strong>Ask before this step</strong>. The
          run then waits until an owner or admin of the group approves it. You
          can look at what will be sent and change it first. If you decline, the
          steps after it are skipped too.
        </p>
        <Bullets>
          <li>
            A waiting run shows <strong>Waiting for you</strong> on the
            Workflows page. No message is sent about it, and it waits without a
            time limit.
          </li>
          <li>
            Steps added before this setting existed don't ask until you turn it
            on.
          </li>
          <li>Run Only This Step never asks.</li>
        </Bullets>
      </Section>

      <Section title="Follow a run">
        <p>
          The <strong>Runs</strong> tab in the editor lists each run with the
          input, output and errors of every step. The Workflows page shows the
          state of the last one:
        </p>
        <DocsTable
          head={["Status", "Meaning"]}
          rows={[
            {
              id: "running",
              cells: [
                "Running",
                "Steps are working. Agents can take 30 minutes or more.",
              ],
            },
            {
              id: "waiting",
              cells: ["Waiting for you", "A step asks for approval."],
            },
            { id: "success", cells: ["Succeeded", "The run is done."] },
            {
              id: "error",
              cells: [
                "Failed",
                "A step failed. Open Runs to read its error message.",
              ],
            },
          ]}
        />
      </Section>

      <Section title="Report on the latest commits">
        <p>
          Put <strong>Write Commit Report</strong> after a List Commits step to
          get a readable report of the work, grouped by repository. In its
          Commits field, pick the List Commits step itself with <Code>@</Code>.
          To send the report, use its <Code>document</Code> in a later step such
          as Google Chat's Send Message.
        </p>
        <Bullets>
          <li>
            If it says that it is not complete, raise{" "}
            <strong>Results per repository</strong> in List Commits.
          </li>
          <li>
            Choose who it is written for, its length and whether authors are
            named in the step's settings.
          </li>
        </Bullets>
      </Section>

      <Section title="Draw the architecture of a repository">
        <p>
          Choose <strong>From a repository</strong> on the{" "}
          <AppLink href="/diagrams">Diagrams</AppLink> page and enter a GitHub
          or Bitbucket address. An agent reads the code, and the finished
          diagram is added to the page, where owners and admins can change it.
          It needs an AI Gateway connection with all of its fields.
        </p>
        <Bullets>
          <li>
            The first time, this adds the workflow{" "}
            <strong>Draw architecture</strong> to your group. You can also start
            it from a project page, or change it. For example, its Draw
            Architecture step takes extra instructions.
          </li>
          <li>
            Drawing a repository again adds a new diagram. The earlier ones stay
            as they are, with your changes.
          </li>
          <li>
            The agent chooses what to show, so check the diagram before you rely
            on it.
          </li>
        </Bullets>
      </Section>

      <Section title="Share, copy and export">
        <Bullets>
          <li>
            <strong>Share with groups</strong> in the toolbar makes a workflow
            available to your groups. New workflows are shared with the group
            you are working in.
          </li>
          <li>
            <strong>Public</strong> lets anyone with the link see the steps and
            their settings, and copy the workflow. Credentials and runs stay
            private.
          </li>
          <li>
            <strong>Export</strong> downloads the workflow as code, to run it in
            your own project.
          </li>
        </Bullets>
      </Section>
    </DocsPage>
  );
}
