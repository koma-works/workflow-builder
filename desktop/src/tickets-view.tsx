/** The person's tickets, read through the workflow builder they sign in to */
import { ArrowLeft, ExternalLink, LogOut, RefreshCw } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useDebounceValue } from "usehooks-ts";
import { brand } from "@/brand/config";
import { EmptyState, LoadState } from "@/components/projects/load-state";
import { JiraStatusBadge } from "@/components/tickets/jira-status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useLoad } from "@/hooks/use-load";
import { getErrorMessage } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import {
  backend,
  type TicketPage,
  type TicketSummary,
  type TicketTools,
} from "./backend";
import { Screen } from "./setup-screens";

const MINE = "mine";
/** Site of the projects that only exist in the workflow builder */
const NOT_JIRA = "custom";
/** What a builder answers when it is older than this tool */
const NO_MY_TICKETS = "list_my_tickets not found";

type Read = <Name extends keyof TicketTools>(
  tool: Name,
  input: TicketTools[Name]["input"]
) => Promise<TicketTools[Name]["output"]>;

function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [isWaiting, setIsWaiting] = useState(false);
  const [error, setError] = useState("");
  const isCancelled = useRef(false);

  const signIn = async () => {
    isCancelled.current = false;
    setIsWaiting(true);
    setError("");
    try {
      await backend.signIn(brand.url);
      onSignedIn();
    } catch (reason) {
      if (!isCancelled.current) {
        setError(getErrorMessage(reason));
      }
      setIsWaiting(false);
    }
  };
  const cancel = () => {
    isCancelled.current = true;
    backend.cancelSignIn();
  };

  return (
    <Screen title="See your tickets">
      <p className="text-muted-foreground">
        Sign in to the workflow builder once, in your browser. The app then
        shows the tickets of the group you work in there. It can only read.
      </p>
      {error && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}
      {isWaiting ? (
        <div className="flex flex-wrap items-center gap-3">
          <Spinner />
          <output>Finish signing in in your browser.</output>
          <Button onClick={cancel} size="sm" variant="outline">
            Cancel
          </Button>
        </div>
      ) : (
        <Button onClick={signIn}>Sign in</Button>
      )}
    </Screen>
  );
}

function OpenTicketButton({ url }: { url: string }) {
  // Tickets that are not from Jira have a path in the workflow builder
  const page = new URL(url, brand.url);
  const isJira = page.origin !== new URL(brand.url).origin;
  return (
    <Button
      onClick={() => backend.openPage(page.href)}
      size="sm"
      variant="outline"
    >
      <ExternalLink />
      {isJira ? "Open in Jira" : "Open in browser"}
    </Button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-medium">{title}</h2>
      {children}
    </section>
  );
}

function TicketDetails({
  summary,
  read,
  onBack,
}: {
  summary: TicketSummary;
  read: Read;
  onBack: () => void;
}) {
  const { data, error, isLoading, reload } = useLoad(summary.key, () =>
    read("get_ticket", { key: summary.key })
  );
  const ticket = data?.ticket;
  const { status, statusCategory } = ticket ?? summary;
  const details = ticket && [
    ["Type", ticket.issueType],
    ["Priority", ticket.priority],
    ["Assignee", ticket.assignee ?? "Unassigned"],
    ["Reporter", ticket.reporter],
    ["Labels", ticket.labels?.join(", ")],
    ["Changed", ticket.updated && getRelativeTime(ticket.updated)],
  ];
  const comments = ticket?.comments ?? [];

  return (
    <article className="mx-auto max-w-3xl space-y-6 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button autoFocus onClick={onBack} size="sm" variant="ghost">
          <ArrowLeft />
          All tickets
        </Button>
        <OpenTicketButton url={summary.url} />
      </div>
      <header className="space-y-2">
        <p className="flex items-center gap-2 text-muted-foreground">
          {summary.key}
          <JiraStatusBadge
            status={status ?? null}
            statusCategory={statusCategory}
          />
        </p>
        <h1 className="break-words font-semibold text-xl">
          {ticket?.summary ?? summary.summary}
        </h1>
      </header>
      {!details || error ? (
        <LoadState error={isLoading ? null : error} onRetry={reload} />
      ) : (
        <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
            {details.map(
              ([name, value]) =>
                value && (
                  <div className="contents" key={name}>
                    <dt className="text-muted-foreground">{name}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                )
            )}
          </dl>
          <Section title="Description">
            <p className="whitespace-pre-wrap break-words">
              {ticket.description?.trim() || "No description"}
            </p>
          </Section>
          <Section title={`Comments (${comments.length})`}>
            <ul className="space-y-3">
              {comments.map((comment, index) => (
                <li
                  className="rounded-lg border bg-card px-4 py-3"
                  // biome-ignore lint/suspicious/noArrayIndexKey: the list doesn't change
                  key={index}
                >
                  <p className="text-muted-foreground">
                    {comment.author ?? "Someone"}
                    {comment.createdAt &&
                      `, ${getRelativeTime(comment.createdAt)}`}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words">
                    {comment.body}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </article>
  );
}

function TicketRow({
  ticket,
  onOpen,
}: {
  ticket: TicketSummary;
  onOpen: () => void;
}) {
  const details = [
    ticket.key,
    ticket.issueType,
    ticket.priority,
    // Left out in the list of the person's own tickets
    ticket.assignee === null ? "Unassigned" : ticket.assignee,
    ticket.updated && `changed ${getRelativeTime(ticket.updated)}`,
  ];
  return (
    <li>
      <button
        className="flex w-full items-center gap-4 px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:bg-muted"
        onClick={onOpen}
        type="button"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{ticket.summary}</span>
          <span className="block truncate text-muted-foreground">
            {details.filter(Boolean).join(", ")}
          </span>
        </span>
        <JiraStatusBadge
          className="max-w-40 shrink-0"
          status={ticket.status}
          statusCategory={ticket.statusCategory}
        />
      </button>
    </li>
  );
}

function TicketResults({
  tickets: { data, error, isLoading, reload },
  isMine,
  search,
  onOpen,
}: {
  tickets: ReturnType<typeof useLoad<TicketPage | null>>;
  isMine: boolean;
  search: string;
  onOpen: (ticket: TicketSummary) => void;
}) {
  if (!data || error) {
    return <LoadState error={isLoading ? null : error} onRetry={reload} />;
  }
  const shown = isMine
    ? data.tickets.filter(({ key, summary }) =>
        `${key} ${summary}`.toLowerCase().includes(search)
      )
    : data.tickets;
  if (shown.length === 0) {
    return (
      <EmptyState
        title={search ? "No ticket matches your search" : "No open tickets"}
      />
    );
  }
  return (
    <>
      <ul
        aria-busy={isLoading}
        className="divide-y overflow-hidden rounded-lg border bg-card aria-busy:opacity-60"
      >
        {shown.map((ticket) => (
          <TicketRow
            key={ticket.key}
            onOpen={() => onOpen(ticket)}
            ticket={ticket}
          />
        ))}
      </ul>
      {data.hasMore && (
        <p className="text-muted-foreground">
          Only the tickets updated last are shown.
          {!isMine && " Search to find older ones."}
        </p>
      )}
    </>
  );
}

function TicketList({
  read,
  onOpen,
  onSignOut,
}: {
  read: Read;
  onOpen: (ticket: TicketSummary) => void;
  onSignOut: () => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [hasMine, setHasMine] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounceValue(search.trim(), 300);
  const [includeDone, setIncludeDone] = useState(false);
  const projects = useLoad("projects", () => read("list_projects", {}));

  const firstProject =
    projects.data?.find(({ site }) => site !== NOT_JIRA) ?? projects.data?.[0];
  const source = chosen ?? (hasMine ? MINE : firstProject?.projectKey);
  const isMine = source === MINE;

  const loadTickets = async () => {
    if (!source) {
      return null;
    }
    if (!isMine) {
      return await read("search_project_tickets", {
        projectKey: source,
        search: debouncedSearch,
        includeDone,
      });
    }
    try {
      return await read("list_my_tickets", {});
    } catch (reason) {
      if (getErrorMessage(reason).includes(NO_MY_TICKETS)) {
        setHasMine(false);
      }
      throw reason;
    }
  };
  const tickets = useLoad(
    // One's own tickets come all at once, so they are searched here
    isMine ? MINE : `${source}/${includeDone}/${debouncedSearch}`,
    loadTickets
  );

  const renderTickets = () => {
    if (source) {
      return (
        <TicketResults
          isMine={isMine}
          onOpen={onOpen}
          search={search.trim().toLowerCase()}
          tickets={tickets}
        />
      );
    }
    if (projects.data) {
      return <EmptyState title="Your group has no projects yet" />;
    }
    return (
      <LoadState
        error={projects.isLoading ? null : projects.error}
        onRetry={projects.reload}
      />
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Select onValueChange={setChosen} value={source ?? ""}>
          <SelectTrigger aria-label="Which tickets" className="w-48">
            <SelectValue placeholder="Project" />
          </SelectTrigger>
          <SelectContent>
            {hasMine && <SelectItem value={MINE}>Assigned to me</SelectItem>}
            {projects.data?.map(({ projectKey }) => (
              <SelectItem key={projectKey} value={projectKey}>
                {projectKey}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          aria-label="Search tickets"
          className="w-56"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search text or number"
          type="search"
          value={search}
        />
        {!isMine && (
          <div className="flex items-center gap-2">
            <Checkbox
              checked={includeDone}
              id="include-done"
              onCheckedChange={(checked) => setIncludeDone(checked === true)}
            />
            <Label htmlFor="include-done">Show done</Label>
          </div>
        )}
        <div className="ml-auto flex">
          <Button
            aria-label="Refresh"
            disabled={tickets.isLoading}
            onClick={tickets.reload}
            size="icon"
            title="Refresh"
            variant="ghost"
          >
            <RefreshCw />
          </Button>
          <Button
            aria-label="Sign out of the workflow builder"
            onClick={onSignOut}
            size="icon"
            title="Sign out of the workflow builder"
            variant="ghost"
          >
            <LogOut />
          </Button>
        </div>
      </div>
      {renderTickets()}
    </div>
  );
}

export function TicketsView() {
  const [isSignedIn, setIsSignedIn] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<TicketSummary | null>(null);

  useEffect(() => {
    backend
      .isSignedIn()
      .then(setIsSignedIn)
      .catch((reason) => setError(getErrorMessage(reason)));
  }, []);

  const read: Read = async (tool, input) => {
    const answer = await backend.readBuilder(tool, input);
    if (answer === null) {
      setOpen(null);
      setIsSignedIn(false);
      throw new Error("Sign in to the workflow builder again");
    }
    return answer;
  };
  const signOut = async () => {
    try {
      await backend.signOut();
      setIsSignedIn(false);
    } catch (reason) {
      setError(getErrorMessage(reason));
    }
  };

  if (isSignedIn === false) {
    return <SignInScreen onSignedIn={() => setIsSignedIn(true)} />;
  }
  return (
    <main className="min-h-0 flex-1 overflow-y-auto p-4">
      {error && (
        <p className="mb-4 text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
      {isSignedIn && (
        // Stays there, so that going back finds the same list
        <div className={open ? "hidden" : undefined}>
          <TicketList onOpen={setOpen} onSignOut={signOut} read={read} />
        </div>
      )}
      {open && (
        <TicketDetails
          key={open.key}
          onBack={() => setOpen(null)}
          read={read}
          summary={open}
        />
      )}
    </main>
  );
}
