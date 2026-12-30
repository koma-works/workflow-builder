import {
  Bullets,
  DocsLink,
  DocsPage,
  DocsTable,
  Section,
  Steps,
} from "../prose";

const YES = "Yes";
const NO = "No";

/** What each role may do in a group. The rules are in lib/db/groups.ts. */
const PERMISSIONS: {
  action: string;
  member: boolean;
  admin: boolean;
  owner: boolean;
}[] = [
  {
    action: "See workflows, their steps and their runs",
    member: true,
    admin: true,
    owner: true,
  },
  {
    action: "Create, copy, edit and run workflows",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "Approve steps that ask first",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "Validate tickets and start work on them",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "See diagrams and download their JSON",
    member: true,
    admin: true,
    owner: true,
  },
  {
    action: "Create, edit and delete diagrams",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "See custom projects and tickets, and sync Jira tickets",
    member: true,
    admin: true,
    owner: true,
  },
  {
    action: "Create, edit and delete custom projects and tickets",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "Link and unlink repositories",
    member: true,
    admin: true,
    owner: true,
  },
  {
    action: "See the saved notes, files and skills of linked repositories",
    member: true,
    admin: true,
    owner: true,
  },
  {
    action: "Add and remove files and skills of linked repositories",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "Delete workflows",
    member: false,
    admin: false,
    owner: true,
  },
  {
    action: "Add, view and change the group's connections",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "Create and revoke the group's API keys",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "Change the group's name and logo, invite and remove people",
    member: false,
    admin: true,
    owner: true,
  },
  {
    action: "Add or remove owners, delete the group",
    member: false,
    admin: false,
    owner: true,
  },
];

export function GroupsPage() {
  return (
    <DocsPage slug="groups">
      <Section title="What a group is">
        <p>
          A group is a team that works on the same workflows and connections
          without sharing passwords. You can be in several groups. Switch
          between them in the user menu, and the lists follow.
        </p>
      </Section>

      <Section title="What each role can do">
        <DocsTable
          head={["In the group", "Member", "Admin", "Owner"]}
          rows={PERMISSIONS.map(({ action, member, admin, owner }) => ({
            id: action,
            cells: [
              action,
              ...[member, admin, owner].map((isAllowed) =>
                isAllowed ? YES : NO
              ),
            ],
          }))}
        />
        <p>
          Members can look at everything but not change it, also for workflows
          they made themselves before. A workflow that is in no group belongs to
          the person who created it. A group always has at least one owner. Your
          own role is shown under <strong>Groups</strong> in the user menu.
        </p>
      </Section>

      <Section title="Invite people">
        <Steps>
          <li>
            Open <strong>Groups</strong> in the user menu and choose the group.
          </li>
          <li>
            Copy the invite link and send it. New people create their account
            through it, and people with an account join by opening it.
          </li>
          <li>
            People join as members. Change their role in the same place if they
            need more.
          </li>
        </Steps>
        <p>
          The link works for any number of people until someone resets it. Reset
          it if it reaches the wrong person. Nobody can create an account
          without an invite link.
        </p>
      </Section>

      <Section title="Share workflows and connections">
        <Bullets>
          <li>
            Workflows you create are shared with the group you are working in.
            Only the person who created a workflow can make it public or share
            it with more groups, and only with groups where they are an owner or
            admin.
          </li>
          <li>
            A group connection belongs to the group and stays when a person
            leaves. A personal connection can be shared too, but stays yours.
          </li>
          <li>
            Nobody can read the credentials of a connection that is only shared
            with them. See <DocsLink to="connections">Connections</DocsLink>.
          </li>
        </Bullets>
      </Section>
    </DocsPage>
  );
}
