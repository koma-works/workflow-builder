/** The commands of the Rust side, see src-tauri/src/main.rs */
import { Channel, invoke } from "@tauri-apps/api/core";
import type { FromHelper, ToHelper } from "./protocol";

export type Folder = { path: string; name: string; isTrusted: boolean };

export type Setup = { folder: Folder | null; hasKey: boolean };

export type TicketSummary = {
  key: string;
  summary: string;
  status: string | null;
  statusCategory: string | null;
  issueType: string | null;
  priority: string | null;
  /** Null when nobody has it */
  assignee?: string | null;
  updated: string | null;
  /** In Jira, or a path in the workflow builder */
  url: string;
};

type Ticket = Partial<TicketSummary> & {
  description?: string;
  reporter?: string;
  labels?: string[];
  comments?: { author?: string; body: string; createdAt?: string }[];
};

export type TicketPage = { tickets: TicketSummary[]; hasMore: boolean };

/** The tools of the builder's MCP server that src-tauri/src/builder.rs allows */
export type TicketTools = {
  list_my_tickets: { input: Record<string, never>; output: TicketPage };
  list_projects: {
    input: Record<string, never>;
    output: { projectKey: string; site: string }[];
  };
  search_project_tickets: {
    input: { projectKey: string; search: string; includeDone: boolean };
    output: TicketPage;
  };
  get_ticket: { input: { key: string }; output: { ticket: Ticket } };
};

export const backend = {
  getSetup: () => invoke<Setup>("get_setup"),
  /** Opens the folder dialog. Nothing changes when the person cancels it */
  chooseFolder: () => invoke<Setup>("choose_folder"),
  trustFolder: () => invoke<Setup>("trust_folder"),
  saveKey: (key: string) => invoke<Setup>("save_key", { key }),
  removeKey: () => invoke<Setup>("remove_key"),
  startChat: (handleMessage: (message: FromHelper) => void) =>
    invoke<void>("start_chat", {
      onMessage: new Channel<FromHelper>(handleMessage),
    }),
  send: (message: ToHelper) => invoke<void>("send_to_helper", { message }),
  /** Opens in the browser */
  openPage: (url: string) => invoke<void>("open_page", { url }),
  isSignedIn: () => invoke<boolean>("is_signed_in"),
  /** Done when the person has signed in with their browser */
  signIn: (builderUrl: string) => invoke<void>("sign_in", { builderUrl }),
  cancelSignIn: () => invoke<void>("cancel_sign_in"),
  signOut: () => invoke<void>("sign_out"),
  /** Null when the person has to sign in */
  readBuilder: <Name extends keyof TicketTools>(
    tool: Name,
    input: TicketTools[Name]["input"]
  ) =>
    invoke<TicketTools[Name]["output"] | null>("read_builder", { tool, input }),
};
