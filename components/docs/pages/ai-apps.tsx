import {
  Bullets,
  Code,
  CodeBlock,
  DocsLink,
  DocsPage,
  Section,
  Steps,
} from "../prose";

const CLAUDE_CODE_EXAMPLE =
  "claude mcp add --transport http workflow-builder https://your-address/api/mcp";

export function AiAppsPage() {
  return (
    <DocsPage slug="ai-apps">
      <Section title="What it is for">
        <p>
          Claude Code, Cursor and other AI apps can connect to this app through
          MCP, a standard way to give them tools. While you work on a ticket in
          your editor, the AI app can look up the ticket and what your team
          saved about the code, or start a workflow for you.
        </p>
      </Section>

      <Section title="Connect Claude Code">
        <Steps>
          <li>
            Open <strong>Connected Apps</strong> in the user menu and copy the
            command. It looks like this:
            <CodeBlock>{CLAUDE_CODE_EXAMPLE}</CodeBlock>
          </li>
          <li>Run it in a terminal, in the folder of your project.</li>
          <li>
            Start Claude Code, type <Code>/mcp</Code>, choose the server and
            sign in. Your browser opens.
          </li>
          <li>
            Choose if it may start workflows, then choose{" "}
            <strong>Connect</strong>.
          </li>
        </Steps>
        <p>
          In other apps, add a remote MCP server with the address from{" "}
          <strong>Connected Apps</strong>. The app must support signing in with
          OAuth.
        </p>
      </Section>

      <Section title="What you can ask">
        <Bullets>
          <li>
            "Get ticket PROJ-123 and what we know about its code, then plan the
            change."
          </li>
          <li>"Which tickets are assigned to me?"</li>
          <li>"Which skills did our team add for this repository?"</li>
          <li>"Show the architecture diagram and explain it."</li>
          <li>"Start the Validate Jira ticket workflow for PROJ-123."</li>
          <li>"Why did the last run fail?"</li>
        </Bullets>
      </Section>

      <Section title="What it may do">
        <Bullets>
          <li>
            It acts as you. It sees the group you are working in here, so switch
            the group in the user menu to give it another one.
          </li>
          <li>
            In a group where you are a member, it can only read. See{" "}
            <DocsLink to="groups">Groups and roles</DocsLink>.
          </li>
          <li>
            It can't change workflows, tickets or connections, and it never sees
            the keys of a connection.
          </li>
          <li>
            Steps that ask first still wait for a person in this app. The AI app
            can't approve them.
          </li>
        </Bullets>
      </Section>

      <Section title="Disconnect an app">
        <p>
          Open <strong>Connected Apps</strong> in the user menu and choose the
          bin next to the app. It loses access at once. Runs it started go on.
        </p>
      </Section>
    </DocsPage>
  );
}
