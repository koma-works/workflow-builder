import { Bullets, Code, DocsPage, DocsTable, Section } from "../prose";

export function AgentPage() {
  return (
    <DocsPage slug="agent">
      <Section title="Open the agent">
        <p>
          Use the <strong>Agent</strong> button at the bottom right of any page,
          or press <Code>⌘K</Code> (<Code>Ctrl K</Code> on Windows). The chat
          stays open while you move between pages.
        </p>
      </Section>

      <Section title="What you can ask">
        <Bullets>
          <li>"Which runs failed this week, and why?"</li>
          <li>"Is anything waiting for my approval?"</li>
          <li>"Explain step by step what this workflow does."</li>
          <li>
            "Build a workflow that posts new Jira tickets to Google Chat."
          </li>
          <li>"After GetTicket, add a step that posts to Slack."</li>
          <li>
            "Start the Validate Jira ticket workflow for ticket PROJ-123."
          </li>
        </Bullets>
        <p>
          It sees the workflows, runs, projects and tickets of the group you are
          working in. It can change only the workflow that is open on the
          canvas, or build a new one.
        </p>
      </Section>

      <Section title="Set up a project in the chat">
        <p>
          Ask it to <strong>set up a new project</strong>, or to go on with one
          that exists. It goes through 5 steps: the project, its repository, the
          workflows you want to use, the connections those need, such as a
          Google Chat webhook, and notes for the coding agents.
        </p>
        <Bullets>
          <li>
            Each step is a card. Nothing is saved until you choose its button,
            and you can skip any of them.
          </li>
          <li>
            Everything is saved in this app. Nothing is created or changed in
            Jira.
          </li>
          <li>
            Keys and webhook addresses go into the connection form and are saved
            encrypted. Don't paste them in the chat.
          </li>
          <li>
            Notes are saved with the repository, under{" "}
            <strong>Files and skills</strong>. You can read or remove them
            there.
          </li>
          <li>In a group, this needs an owner or admin.</li>
        </Bullets>
      </Section>

      <Section title="What it may do on its own">
        <p>
          The setting below the message box decides this. Each person sets it
          for themselves. In a group where you are a member, the agent only
          looks things up.
        </p>
        <DocsTable
          head={["Setting", "What happens"]}
          rows={[
            {
              id: "look",
              cells: [
                "Only look things up",
                "It reads and answers. It can't start or change anything.",
              ],
            },
            {
              id: "ask",
              cells: [
                "Ask before it starts one",
                "The default. You see each workflow with its input before it starts. Changes on the canvas are made at once.",
              ],
            },
            {
              id: "alone",
              cells: [
                "Start them alone",
                "Workflows start without asking. Steps that are set to ask first still wait for you.",
              ],
            },
          ]}
        />
      </Section>

      <Section title="Good to know">
        <Bullets>
          <li>
            Use <strong>Undo</strong> in the toolbar to take back a change it
            made on the canvas, then save.
          </li>
          <li>
            The chat is kept only in the browser tab, and is gone when you close
            it.
          </li>
          <li>
            It can be wrong. Its answers link to the workflow, run or ticket
            they come from, so you can check.
          </li>
        </Bullets>
      </Section>
    </DocsPage>
  );
}
