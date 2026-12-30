"use client";

import { useSetAtom } from "jotai";
import { Check, ExternalLink, Hand } from "lucide-react";
import Link from "next/link";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { ConfigureConnectionOverlay } from "@/components/overlays/add-connection-overlay";
import { useOverlay } from "@/components/overlays/overlay-provider";
import { suggestKey } from "@/components/projects/custom-project-dialog";
import { LoadState } from "@/components/projects/load-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLoad } from "@/hooks/use-load";
import type { AgentChat } from "@/lib/agent/agent-chat-store";
import type { OnboardingPart } from "@/lib/agent/agent-shared";
import {
  getNotesFile,
  hasSecret,
  ONBOARDING_STAGES,
  type OnboardingOutput,
  type OnboardingToolName,
  parseRepository,
} from "@/lib/agent/onboarding";
import { api } from "@/lib/api-client";
import { integrationsVersionAtom } from "@/lib/integrations-store";
import { readUpload } from "@/lib/projects/read-uploads";
import {
  CUSTOM_SOURCE,
  type RepositoryConnection,
  type RepositoryProvider,
} from "@/lib/projects-shared";
import type { IntegrationType } from "@/lib/types/integration";
import { getErrorMessage } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import { getIntegration } from "@/plugins";

/*
  Setting up a project in the chat, 1 step at a time. Follows these AX Patterns
  (https://axpatterns.design, CC BY 4.0):
  - Smart onboarding: answers to tap, why it is asked, the end in sight, and a
    way to skip every step.
  - Structured prompt: a note next to the field that is missing, no dead button.
  - Approval gate: the button names what it saves, and nothing is saved before.
*/

const PROVIDER_LABEL: Record<RepositoryProvider, string> = {
  bitbucket: "Bitbucket",
  github: "GitHub",
};

type PartOf<Name extends OnboardingToolName> = Extract<
  OnboardingPart,
  { type: `tool-${Name}` }
>;
type InputOf<Name extends OnboardingToolName> = Extract<
  PartOf<Name>,
  { state: "input-available" }
>["input"];

type CardProps<Name extends OnboardingToolName> = {
  input: InputOf<Name>;
  onAnswer: (output: OnboardingOutput<Name>) => void;
  onSkip: () => void;
};

/** Saves once at a time, and keeps the reason when it didn't work */
function useSave() {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (run: () => Promise<void>) => {
    setIsSaving(true);
    setError(null);
    try {
      await run();
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };
  return { isSaving, error, setError, save };
}

function StepCard({
  stage,
  title,
  description,
  children,
}: {
  stage: (typeof ONBOARDING_STAGES)[number] | undefined;
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 rounded-lg border bg-card p-4 text-sm"
    >
      <div>
        <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
          <Hand aria-hidden="true" className="size-3.5 text-warning" />
          <span className="font-medium text-warning">Waiting for you</span>
          {stage && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Step {ONBOARDING_STAGES.indexOf(stage) + 1} of{" "}
                {ONBOARDING_STAGES.length}, {stage.toLowerCase()}
              </span>
            </>
          )}
        </p>
        <h3 className="mt-1 font-semibold text-base" id={id}>
          {title}
        </h3>
        <p className="mt-1 text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function ErrorNote({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p className="break-words text-destructive text-sm" id={id} role="alert">
      {children}
    </p>
  );
}

/** The button that saves, next to the one that skips the step */
function Actions({
  label,
  isSaving = false,
  isDisabled = false,
  onSkip,
}: {
  label?: string;
  isSaving?: boolean;
  isDisabled?: boolean;
  onSkip: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {label && (
        <Button
          className="min-h-11 max-md:flex-1"
          disabled={isSaving || isDisabled}
          type="submit"
        >
          {isSaving ? "Saving" : label}
        </Button>
      )}
      <Button
        className="min-h-11"
        disabled={isSaving}
        onClick={onSkip}
        type="button"
        variant="ghost"
      >
        Skip
      </Button>
    </div>
  );
}

function QuestionCard({
  input: { stage, question, why, options, isMultiple },
  onAnswer,
  onSkip,
}: CardProps<"ask_question">) {
  const id = useId();
  const [chosen, setChosen] = useState<string[]>([]);
  const [isOther, setIsOther] = useState(false);
  const [other, setOther] = useState("");
  const [isMissing, setIsMissing] = useState(false);

  const choose = (option: string) => {
    if (!isMultiple) {
      onAnswer({ status: "answered", answers: [option] });
      return;
    }
    setIsMissing(false);
    setChosen((current) =>
      current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option]
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const answers = [...chosen, ...(isOther ? [other.trim()] : [])].filter(
      Boolean
    );
    if (answers.length === 0) {
      setIsMissing(true);
      return;
    }
    onAnswer({ status: "answered", answers });
  };

  return (
    <StepCard description={why} stage={stage} title={question}>
      <form className="space-y-4" onSubmit={submit}>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">
            {isMultiple ? "Choose 1 or more" : "Choose 1"}
          </legend>
          {options.map((option) => {
            const isChosen = chosen.includes(option);
            return (
              <Button
                aria-pressed={isMultiple ? isChosen : undefined}
                className="h-auto min-h-11 max-w-full whitespace-normal text-left"
                key={option}
                onClick={() => choose(option)}
                type="button"
                variant={isChosen ? "secondary" : "outline"}
              >
                {isChosen && <Check aria-hidden="true" />}
                {option}
              </Button>
            );
          })}
          <Button
            aria-expanded={isOther}
            className="min-h-11"
            onClick={() => setIsOther(!isOther)}
            type="button"
            variant={isOther ? "secondary" : "outline"}
          >
            Other
          </Button>
        </fieldset>
        {isOther && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-other`}>Your answer</Label>
            <Input
              autoFocus
              id={`${id}-other`}
              onChange={(event) => {
                setOther(event.target.value);
                setIsMissing(false);
              }}
              value={other}
            />
          </div>
        )}
        {isMissing && (
          <ErrorNote>
            {isMultiple
              ? "Choose at least 1 answer, or skip this"
              : "Type your answer, or skip this"}
          </ErrorNote>
        )}
        <Actions
          label={isMultiple || isOther ? "Send answer" : undefined}
          onSkip={onSkip}
        />
      </form>
    </StepCard>
  );
}

function ProjectCard({ input, onAnswer, onSkip }: CardProps<"create_project">) {
  const id = useId();
  const [name, setName] = useState(input.name ?? "");
  // Follows the name until the person types a key
  const [typedKey, setTypedKey] = useState(input.key?.toUpperCase() ?? null);
  const { isSaving, error, save } = useSave();
  const key = typedKey ?? suggestKey(name);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save(async () => {
      const project = await api.project.create({ name, key });
      onAnswer({
        status: "created",
        projectKey: project.key,
        projectName: project.name,
      });
    });
  };

  return (
    <StepCard
      description="It exists only in this app, with its own tickets and repositories. Nothing is sent to Jira."
      stage={input.stage}
      title="Create the project?"
    >
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            maxLength={255}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Web shop"
            required
            value={name}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-key`}>Key</Label>
          <Input
            aria-describedby={`${id}-key-help`}
            className="font-mono"
            id={`${id}-key`}
            maxLength={10}
            onChange={(event) => setTypedKey(event.target.value.toUpperCase())}
            pattern="[A-Z][A-Z0-9_]+"
            required
            title="2 to 10 letters or numbers, starting with a letter"
            value={key}
          />
          <p className="text-muted-foreground text-xs" id={`${id}-key-help`}>
            Tickets are numbered with it, such as {key || "APP"}-1. It can't be
            changed later.
          </p>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Actions isSaving={isSaving} label="Create project" onSkip={onSkip} />
      </form>
    </StepCard>
  );
}

/** Opens the form for a connection. What is typed there never gets to the chat */
function useConnectionForm(onAdded: () => void) {
  const { open } = useOverlay();
  const setVersion = useSetAtom(integrationsVersionAtom);
  return (type: IntegrationType) =>
    open(ConfigureConnectionOverlay, {
      type,
      onSuccess: () => {
        // The editor loads its connections again
        setVersion((version) => version + 1);
        onAdded();
      },
    });
}

function ConnectionSelect({
  id,
  connections,
  value,
  onChange,
}: {
  id: string;
  connections: RepositoryConnection[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Connection to read it with</Label>
      <Select onValueChange={onChange} value={value}>
        <SelectTrigger className="w-full" id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {connections.map((connection) => (
            <SelectItem key={connection.id} value={connection.id}>
              {[PROVIDER_LABEL[connection.provider], connection.name]
                .filter(Boolean)
                .join(", ")}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function RepositoryCard({
  input,
  onAnswer,
  onSkip,
}: CardProps<"link_repository">) {
  const id = useId();
  const [address, setAddress] = useState(input.repository ?? "");
  const [chosenId, setChosenId] = useState<string | null>(null);
  const { isSaving, error, setError, save } = useSave();
  const {
    data,
    error: loadError,
    isLoading,
    reload,
  } = useLoad(input.projectKey, () =>
    api.project.get(input.projectKey, CUSTOM_SOURCE)
  );
  const openForm = useConnectionForm(reload);

  const repository = parseRepository(address);
  // The link says where the repository is, so other connections can't read it
  const connections = (data?.repositoryConnections ?? []).filter(
    ({ provider }) => !repository?.provider || provider === repository.provider
  );
  const connection =
    connections.find((item) => item.id === chosenId) ?? connections[0];
  const missingProviders: RepositoryProvider[] = repository?.provider
    ? [repository.provider]
    : ["github", "bitbucket"];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!repository) {
      setError("Paste the repository's link, or type it as owner/name");
      return;
    }
    if (!connection) {
      setError("Add a connection first, so the repository can be read");
      return;
    }
    save(async () => {
      const linked =
        data?.repositories.find(
          ({ provider, fullName }) =>
            provider === connection.provider &&
            fullName.toLowerCase() === repository.fullName.toLowerCase()
        ) ??
        (await api.project.linkRepository(input.projectKey, CUSTOM_SOURCE, {
          integrationId: connection.id,
          fullName: repository.fullName,
        }));
      onAnswer({
        status: "linked",
        repository: linked.fullName,
        url: linked.url,
        defaultBranch: linked.defaultBranch,
      });
    });
  };

  return (
    <StepCard
      description={`Workflows and agents of ${input.projectKey} will work on it. The repository itself isn't changed.`}
      stage={input.stage}
      title="Which repository belongs to the project?"
    >
      {data ? (
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-address`}>Repository link</Label>
            <Input
              aria-describedby={error ? `${id}-error` : undefined}
              aria-invalid={error !== null}
              id={`${id}-address`}
              onChange={(event) => {
                setAddress(event.target.value);
                setError(null);
              }}
              placeholder="e.g. https://github.com/owner/name"
              value={address}
            />
          </div>
          {connection ? (
            <ConnectionSelect
              connections={connections}
              id={`${id}-connection`}
              onChange={setChosenId}
              value={connection.id}
            />
          ) : (
            <div className="space-y-2">
              <p>This needs a connection that can read the repository.</p>
              <div className="flex flex-wrap gap-2">
                {missingProviders.map((provider) => (
                  <Button
                    className="min-h-11"
                    key={provider}
                    onClick={() => openForm(provider)}
                    type="button"
                    variant="outline"
                  >
                    Connect {PROVIDER_LABEL[provider]}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {error && <ErrorNote id={`${id}-error`}>{error}</ErrorNote>}
          <Actions
            isSaving={isSaving}
            label="Link repository"
            onSkip={onSkip}
          />
        </form>
      ) : (
        <>
          <LoadState error={isLoading ? null : loadError} onRetry={reload} />
          <Actions onSkip={onSkip} />
        </>
      )}
    </StepCard>
  );
}

function ConnectionCard({
  input,
  onAnswer,
  onSkip,
}: CardProps<"add_connection">) {
  const plugin = getIntegration(input.service as IntegrationType);
  // Some plugins use the connections of another one
  const type =
    plugin?.connectionType ??
    plugin?.type ??
    (input.service as IntegrationType);
  const service = getIntegration(type);
  const isDatabase = type === "database";
  const label = service?.label ?? (isDatabase ? "Database" : input.service);
  const fields = service?.formFields ?? [];
  const openForm = useConnectionForm(() =>
    onAnswer({ status: "added", service: type })
  );

  if (!(service || isDatabase)) {
    return (
      <StepCard
        description="This app has no service with that name."
        stage={input.stage}
        title={`${label} can't be connected`}
      >
        <Actions onSkip={onSkip} />
      </StepCard>
    );
  }
  return (
    <StepCard
      description={input.reason}
      stage={input.stage}
      title={`Connect ${label}?`}
    >
      <div className="rounded-md border px-3 py-2">
        <p className="font-medium">What the form asks for</p>
        <ul className="mt-1 space-y-1 text-muted-foreground">
          {isDatabase && <li>Database URL</li>}
          {fields.map((field) => (
            <li key={field.id}>
              {field.label}
              {field.helpLink && (
                <>
                  {" · "}
                  <a
                    className="underline hover:text-foreground"
                    href={field.helpLink.url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {field.helpLink.text}
                  </a>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-muted-foreground">
        It is saved encrypted in this app. The agent doesn't see it, so don't
        paste it in the chat.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          openForm(type);
        }}
      >
        <Actions label={`Connect ${label}`} onSkip={onSkip} />
      </form>
    </StepCard>
  );
}

/** The project's repositories, with the notes that were saved for each */
async function loadRepositories(projectKey: string) {
  const { repositories } = await api.project.get(projectKey, CUSTOM_SOURCE);
  const file = getNotesFile(projectKey);
  return Promise.all(
    repositories.map(async (repository) => {
      const files = await api.project.getAddedFiles(
        projectKey,
        CUSTOM_SOURCE,
        repository.id
      );
      return {
        ...repository,
        saved: files.find(({ kind, name }) => kind === "file" && name === file),
      };
    })
  );
}

function NotesCard({
  input,
  onAnswer,
  onSkip,
}: CardProps<"save_project_notes">) {
  const id = useId();
  const [notes, setNotes] = useState(input.notes);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const { isSaving, error, setError, save } = useSave();
  const {
    data,
    error: loadError,
    isLoading,
    reload,
  } = useLoad(input.projectKey, () => loadRepositories(input.projectKey));

  const file = getNotesFile(input.projectKey);
  const chosen = (data ?? []).filter((item) => !leftOut.includes(item.id));
  const replaced = chosen.find(({ saved }) => saved)?.saved;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (notes.trim() === "") {
      setError("The notes are empty. Write something, or skip this");
      return;
    }
    if (hasSecret(notes)) {
      setError(
        "There seems to be a key, token or webhook address in the notes. Agents can read them, so take it out first."
      );
      return;
    }
    if (chosen.length === 0) {
      setError("Choose at least 1 repository");
      return;
    }
    save(async () => {
      const [{ name: _name, ...upload }] = await readUpload(
        new File([notes], file)
      );
      // Saving again replaces the file, so a retry after a failure is safe
      for (const repository of chosen) {
        await api.project.addFile(
          input.projectKey,
          CUSTOM_SOURCE,
          repository.id,
          upload
        );
      }
      onAnswer({
        status: "saved",
        file,
        repositories: chosen.map(({ fullName }) => fullName),
        notes,
      });
    });
  };

  const renderContent = () => {
    if (!data) {
      return (
        <>
          <LoadState error={isLoading ? null : loadError} onRetry={reload} />
          <Actions onSkip={onSkip} />
        </>
      );
    }
    if (data.length === 0) {
      return (
        <>
          <p>
            Notes are kept with a repository, and this project has none yet.
            Link one first.
          </p>
          <Actions onSkip={onSkip} />
        </>
      );
    }
    return (
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-notes`}>{file}</Label>
          <Textarea
            aria-describedby={error ? `${id}-error` : undefined}
            className="max-h-80 min-h-40 font-mono text-xs"
            id={`${id}-notes`}
            onChange={(event) => {
              setNotes(event.target.value);
              setError(null);
            }}
            value={notes}
          />
        </div>
        {data.length > 1 ? (
          <fieldset>
            <legend className="font-medium">Save them with</legend>
            {data.map(({ id: repositoryId, fullName }) => (
              <label
                className="flex min-h-11 cursor-pointer items-center gap-3"
                key={repositoryId}
              >
                <input
                  checked={!leftOut.includes(repositoryId)}
                  className="size-4 shrink-0 accent-primary"
                  onChange={() =>
                    setLeftOut((current) =>
                      current.includes(repositoryId)
                        ? current.filter((item) => item !== repositoryId)
                        : [...current, repositoryId]
                    )
                  }
                  type="checkbox"
                />
                <span className="min-w-0 break-words">{fullName}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="text-muted-foreground">Saved with {data[0].fullName}</p>
        )}
        {replaced && (
          <p className="text-warning">
            This replaces the notes from {getRelativeTime(replaced.updatedAt)}.
            They can't be brought back.
          </p>
        )}
        {error && <ErrorNote id={`${id}-error`}>{error}</ErrorNote>}
        <Actions
          isSaving={isSaving}
          label={replaced ? "Replace notes" : "Save notes"}
          onSkip={onSkip}
        />
      </form>
    );
  };

  return (
    <StepCard
      description="Coding agents and ticket reviews read them when they work on the repository. Everyone in your group can see them."
      stage={input.stage}
      title="Save these notes for the agents?"
    >
      {renderContent()}
    </StepCard>
  );
}

function OutsideLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      className="inline-flex items-center gap-1 hover:underline"
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {children}
      <ExternalLink aria-hidden="true" className="size-3.5" />
    </a>
  );
}

/** One line that stays in the chat after the answer */
function describeAnswer(part: OnboardingPart): ReactNode {
  if (part.state !== "output-available") {
    return null;
  }
  const { output } = part;
  switch (output.status) {
    case "answered":
      return output.answers.join(", ");
    case "created":
      return (
        <>
          Project created:{" "}
          <Link
            className="hover:underline"
            href={`/projects/${output.projectKey}?connection=${CUSTOM_SOURCE}`}
          >
            {output.projectName} ({output.projectKey})
          </Link>
        </>
      );
    case "linked":
      return (
        <>
          Repository linked:{" "}
          <OutsideLink href={output.url}>{output.repository}</OutsideLink>
        </>
      );
    case "added":
      return `${getIntegration(output.service as IntegrationType)?.label ?? "Database"} connected`;
    case "saved":
      return `Notes saved with ${output.repositories.join(" and ")}`;
    default:
      return null;
  }
}

const SKIPPED: Record<OnboardingPart["type"], string> = {
  "tool-ask_question": "Question skipped",
  "tool-create_project": "No project created",
  "tool-link_repository": "No repository linked",
  "tool-add_connection": "Not connected",
  "tool-save_project_notes": "Notes not saved",
};

function OpenCard({ part, chat }: { part: OnboardingPart; chat: AgentChat }) {
  if (part.state !== "input-available") {
    return null;
  }
  const { toolCallId } = part;
  const skip =
    <Name extends OnboardingToolName>(name: Name) =>
    () =>
      chat.answerCard(name, toolCallId, {
        status: "declined",
        reason: "The person skipped this step",
      });

  switch (part.type) {
    case "tool-ask_question":
      return (
        <QuestionCard
          input={part.input}
          onAnswer={(output) =>
            chat.answerCard("ask_question", toolCallId, output)
          }
          onSkip={skip("ask_question")}
        />
      );
    case "tool-create_project":
      return (
        <ProjectCard
          input={part.input}
          onAnswer={(output) =>
            chat.answerCard("create_project", toolCallId, output)
          }
          onSkip={skip("create_project")}
        />
      );
    case "tool-link_repository":
      return (
        <RepositoryCard
          input={part.input}
          onAnswer={(output) =>
            chat.answerCard("link_repository", toolCallId, output)
          }
          onSkip={skip("link_repository")}
        />
      );
    case "tool-add_connection":
      return (
        <ConnectionCard
          input={part.input}
          onAnswer={(output) =>
            chat.answerCard("add_connection", toolCallId, output)
          }
          onSkip={skip("add_connection")}
        />
      );
    default:
      return (
        <NotesCard
          input={part.input}
          onAnswer={(output) =>
            chat.answerCard("save_project_notes", toolCallId, output)
          }
          onSkip={skip("save_project_notes")}
        />
      );
  }
}

/** A step of the project setup: the card, or what came of it */
export function OnboardingCard({
  part,
  chat,
  isLive,
  announce,
}: {
  part: OnboardingPart;
  chat: AgentChat;
  /** The answer is still being written, so the card can't be answered yet */
  isLive: boolean;
  announce: (message: string) => void;
}) {
  const isOpen = part.state === "input-available" && !isLive;

  useEffect(() => {
    if (isOpen) {
      announce("Needs your answer");
    }
  }, [isOpen, announce]);

  if (isOpen) {
    return <OpenCard chat={chat} part={part} />;
  }
  if (part.state === "output-error") {
    return (
      <p className="text-muted-foreground text-sm">This step didn't work</p>
    );
  }
  if (part.state !== "output-available") {
    return null;
  }
  if (part.output.status === "declined") {
    return (
      <p className="text-muted-foreground text-sm">{SKIPPED[part.type]}</p>
    );
  }
  return (
    <div className="flex items-start gap-2 text-sm">
      <Check
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="min-w-0 break-words">
        {part.type === "tool-ask_question" && (
          <p className="text-muted-foreground">{part.input.question}</p>
        )}
        <p>{describeAnswer(part)}</p>
      </div>
    </div>
  );
}
