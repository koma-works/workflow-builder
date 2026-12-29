import type { ReactNode } from "react";
import { Bullets, Code, DocsLink, DocsPage, Section } from "../prose";

const PROBLEMS: { title: string; checks: ReactNode[] }[] = [
  {
    title: "A workflow, project or ticket is missing",
    checks: [
      "Check at the top right which group you are working in, and switch if needed.",
      "A project or ticket shows only when the account of the group's Jira connection can open it.",
    ],
  },
  {
    title: "A button for creating or changing something is missing",
    checks: [
      <>
        Your role may not allow it. See{" "}
        <DocsLink key="link" to="groups">
          Groups and roles
        </DocsLink>
        , and ask an owner of the group to change your role.
      </>,
    ],
  },
  {
    title: "A ticket doesn't show up on the Tickets page",
    checks: [
      "Check that the ticket has the label, spelled exactly the same.",
      "Change the ticket once in Jira. Only changes are reported, so older tickets appear after their next change.",
      "In Jira, check that the automation rule ran. Assigning a ticket or moving it to another status needs its own trigger in the rule.",
      "Open the runs of Track Jira tickets. If there is no run, the call from Jira didn't arrive or its API key is wrong.",
      <>
        Labels that contain <Code>import</Code>, <Code>process</Code>,{" "}
        <Code>document</Code>, <Code>global</Code> or <Code>window</Code>, such
        as "important", never match. Choose another label.
      </>,
    ],
  },
  {
    title: "A run failed",
    checks: [
      "Open the workflow, then Runs, and select the failed step to read its error.",
      "If the error is about access, test the step's connection under Connections in the user menu.",
      "After a fix, use Run Only This Step to try that step alone.",
    ],
  },
  {
    title: "A run doesn't finish",
    checks: [
      "If it says Waiting for you, an owner or admin has to open the workflow and answer the question.",
      "Steps with agents take long. Building and testing a pull request can take several hours when all rounds are used.",
      "A run can keep showing Running after the server stopped in the middle of it. Start it again.",
    ],
  },
  {
    title: "A review or coding agent fails",
    checks: [
      "Check that the AI Gateway connection has all fields: the key, the Vercel values and the Git token.",
      "The Git token needs write access to the repository and its pull requests.",
      "For a large repository, raise the time limit in the step.",
      "Repositories must be on GitHub or Bitbucket Cloud.",
    ],
  },
  {
    title: "A field shows the reference instead of its value",
    checks: [
      <>
        The reference was typed by hand. Delete it, type <Code>@</Code> and pick
        the value from the menu.
      </>,
    ],
  },
];

export function TroubleshootingPage() {
  return (
    <DocsPage slug="troubleshooting">
      {PROBLEMS.map(({ title, checks }) => (
        <Section key={title} title={title}>
          <Bullets>
            {checks.map((check, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the list never changes
              <li key={index}>{check}</li>
            ))}
          </Bullets>
        </Section>
      ))}
    </DocsPage>
  );
}
