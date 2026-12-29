"use client";

import { IntegrationIcon } from "@/components/ui/integration-icon";
import { getAllIntegrations } from "@/plugins";
import {
  Bullets,
  Code,
  CodeBlock,
  DocsLink,
  DocsPage,
  DocsTable,
  Section,
  Steps,
} from "../prose";

const WEBHOOK_EXAMPLE = `curl -X POST https://your-address/api/workflows/WORKFLOW_ID/webhook \\
  -H "Authorization: Bearer wfb_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{ "ticket_id": "PROJ-123" }'`;

/** Comes from the installed plugins, so it is always up to date */
function ServiceTable() {
  const services = getAllIntegrations().toSorted((a, b) =>
    a.label.localeCompare(b.label)
  );
  return (
    <DocsTable
      head={["Service", "Steps", "What the connection asks for"]}
      rows={services.map(
        ({ type, label, actions, formFields, connectionType }) => ({
          id: type,
          cells: [
            <span
              className="flex items-center gap-2 whitespace-nowrap"
              key="label"
            >
              <IntegrationIcon className="size-4 shrink-0" integration={type} />
              {label}
            </span>,
            actions.map((action) => action.label).join(", "),
            connectionType && connectionType !== type
              ? `Uses the ${
                  services.find((service) => service.type === connectionType)
                    ?.label ?? connectionType
                } connection`
              : formFields.map((field) => field.label).join(", "),
          ],
        })
      )}
    />
  );
}

export function ConnectionsPage() {
  return (
    <DocsPage slug="connections">
      <Section title="Add a connection">
        <Steps>
          <li>
            Open <strong>Connections</strong> in the user menu and choose{" "}
            <strong>Add Connection</strong>.
          </li>
          <li>
            Under <strong>Belongs to</strong>, pick your group if the whole
            group should use it, or <strong>Only me</strong>.
          </li>
          <li>
            Fill in the fields and choose <strong>Test</strong> to check them.
          </li>
          <li>Pick the connection in each step that needs it.</li>
        </Steps>
        <Bullets>
          <li>
            Credentials are stored encrypted. Only the owners and admins of the
            group can see and change those of a group connection.
          </li>
          <li>
            When you edit a connection, fill in every field again. Saving
            replaces all of them.
          </li>
          <li>
            AI steps are paid through the AI Gateway connection chosen in the
            step.
          </li>
        </Bullets>
      </Section>

      <Section title="Services and their steps">
        <ServiceTable />
        <p>
          The built-in Database Query step uses a Database connection, which is
          a Postgres address.
        </p>
      </Section>

      <Section title="Start a workflow from another system">
        <p>
          Set the trigger to Webhook, copy the address from it, and create a key
          under <strong>API Keys</strong> in the user menu. The full key is
          shown once.
        </p>
        <CodeBlock>{WEBHOOK_EXAMPLE}</CodeBlock>
        <Bullets>
          <li>A personal key starts the workflows you own.</li>
          <li>
            A group key starts any workflow shared with that group, and keeps
            working when a person leaves.
          </li>
          <li>
            Jira tickets use one shared address for all groups,{" "}
            <Code>/api/webhooks/jira-tickets</Code>. See{" "}
            <DocsLink to="onboarding">Project onboarding</DocsLink>.
          </li>
        </Bullets>
      </Section>
    </DocsPage>
  );
}
