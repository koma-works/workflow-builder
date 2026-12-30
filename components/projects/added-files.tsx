"use client";

import {
  FileText,
  Plus,
  Trash2,
  Upload as UploadIcon,
  Wand2,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import type { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import {
  readUpload,
  toSkillContent,
  toSkillUpload,
  type Upload,
} from "@/lib/projects/read-uploads";
import type {
  AddedFile,
  Project,
  ProjectRepositoryInfo,
} from "@/lib/projects-shared";
import { formatSkill, type Skill } from "@/lib/skill-file";
import { getErrorMessage } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import { AddedFileDialog } from "./added-file-dialog";
import { EmptyState, LoadState } from "./load-state";
import { SkillDialog } from "./skill-dialog";

const KILOBYTE = 1024;

function formatSize(bytes: number): string {
  const kilobytes = bytes / KILOBYTE;
  return kilobytes < KILOBYTE
    ? `${Math.ceil(kilobytes)} KB`
    : `${(kilobytes / KILOBYTE).toFixed(1)} MB`;
}

type Confirmation = {
  title: string;
  message: string;
  label: string;
  run: () => Promise<unknown>;
};

function FileItem({
  file,
  onOpen,
  onRemove,
}: {
  file: AddedFile;
  onOpen: () => void;
  onRemove: (() => void) | undefined;
}) {
  const Icon = file.kind === "skill" ? Wand2 : FileText;
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="min-w-0 flex-1">
        <button
          className="block max-w-full truncate text-left font-medium text-sm hover:underline"
          onClick={onOpen}
          type="button"
        >
          {file.name}
        </button>
        {file.description && (
          <p className="line-clamp-2 text-sm">{file.description}</p>
        )}
        <p className="text-muted-foreground text-xs">
          {[
            file.kind === "skill" ? "Skill" : "File",
            formatSize(file.size),
            `${file.addedBy ? `by ${file.addedBy}, ` : ""}${getRelativeTime(file.updatedAt)}`,
          ].join(", ")}
        </p>
      </div>
      {onRemove && (
        <Button
          aria-label={`Remove ${file.name}`}
          className="-my-1 -mr-2"
          onClick={onRemove}
          size="icon"
          title="Remove"
          variant="ghost"
        >
          <Trash2 className="size-4" />
        </Button>
      )}
    </li>
  );
}

/** Files and skills that people added for the agents of a repository */
export function AddedFiles({
  project,
  repository,
  files: { data: files, error, isLoading, reload },
}: {
  project: Project;
  repository: ProjectRepositoryInfo;
  files: ReturnType<typeof useLoad<AddedFile[]>>;
}) {
  const canChange = !useIsReadOnlyMember();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [opened, setOpened] = useState<AddedFile | null>(null);
  // "new", or the skill to change
  const [editing, setEditing] = useState<Skill | "new" | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const ids = [project.key, project.connectionId, repository.id] as const;

  const save = async (uploads: Upload[]) => {
    setIsUploading(true);
    for (const { name, ...file } of uploads) {
      try {
        await api.project.addFile(...ids, file);
        toast.success(`Saved ${name}`);
      } catch (saveError) {
        toast.error(`${name}: ${getErrorMessage(saveError)}`);
      }
    }
    await reload();
    setIsUploading(false);
  };

  const getExisting = (uploads: Upload[]) =>
    uploads.filter(({ kind, name }) =>
      files?.some((file) => file.kind === kind && file.name === name)
    );

  const upload = async (chosen: File[]) => {
    const uploads: Upload[] = [];
    for (const file of chosen) {
      try {
        uploads.push(...(await readUpload(file)));
      } catch (readError) {
        toast.error(`${file.name}: ${getErrorMessage(readError)}`);
      }
    }
    const existing = getExisting(uploads);
    if (existing.length === 0) {
      await save(uploads);
      return;
    }
    setConfirmation({
      title: `Replace ${existing.map(({ name }) => name).join(", ")}?`,
      message: "There is already something with that name. It will be lost.",
      label: "Replace",
      run: () => save(uploads),
    });
  };

  const saveSkill = async (skill: Skill) => {
    try {
      const { name, ...file } = toSkillUpload([
        await toSkillContent(formatSkill(skill)),
      ]);
      if (editing === "new" && getExisting([{ name, ...file }]).length > 0) {
        toast.error(`There is already a skill named ${name}`);
        return false;
      }
      await api.project.addFile(...ids, file);
      toast.success(`Saved ${name}`);
      await reload();
      return true;
    } catch (saveError) {
      toast.error(getErrorMessage(saveError));
      return false;
    }
  };

  const remove = (file: AddedFile) =>
    setConfirmation({
      title: `Remove ${file.name}?`,
      message: "Agents of this group won't get it any more.",
      label: "Remove",
      run: async () => {
        try {
          await api.project.removeAddedFile(...ids, file.id);
          toast.success(`Removed ${file.name}`);
        } catch (removeError) {
          toast.error(getErrorMessage(removeError));
        }
        await reload();
      },
    });

  if (!files) {
    return <LoadState error={isLoading ? null : error} onRetry={reload} />;
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">
        Coding agents get these when they work on this repository. Only your
        group sees them.
        {canChange &&
          " Don't add passwords or keys, and only upload skills you trust, because they can make an agent run commands."}
      </p>
      {canChange && (
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="Files to upload"
            className="hidden"
            multiple
            onChange={(event) => {
              const chosen = [...(event.target.files ?? [])];
              // So that the same file can be chosen again
              event.target.value = "";
              upload(chosen);
            }}
            ref={inputRef}
            type="file"
          />
          <Button
            disabled={isUploading}
            onClick={() => inputRef.current?.click()}
            size="sm"
            title="A SKILL.md, or a .zip or .skill file with one, is added as a skill"
            variant="outline"
          >
            <UploadIcon />
            {isUploading ? "Uploading" : "Upload files or skills"}
          </Button>
          <Button onClick={() => setEditing("new")} size="sm" variant="outline">
            <Plus />
            Write a skill
          </Button>
        </div>
      )}
      {files.length === 0 ? (
        <EmptyState title="No files or skills yet">
          Files hold what the code doesn't say, such as a style guide. A skill
          tells agents how to do something here.
        </EmptyState>
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {files.map((file) => (
            <FileItem
              file={file}
              key={file.id}
              onOpen={() => setOpened(file)}
              onRemove={canChange ? () => remove(file) : undefined}
            />
          ))}
        </ul>
      )}
      {opened && (
        <AddedFileDialog
          file={opened}
          load={() => api.project.getAddedFile(...ids, opened.id)}
          onClose={() => setOpened(null)}
          onEdit={
            canChange
              ? (skill) => {
                  setOpened(null);
                  setEditing(skill);
                }
              : undefined
          }
        />
      )}
      {editing && (
        <SkillDialog
          onClose={() => setEditing(null)}
          onSave={saveSkill}
          skill={editing === "new" ? undefined : editing}
        />
      )}
      <AlertDialog
        onOpenChange={(isOpen) => !isOpen && setConfirmation(null)}
        open={confirmation !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">
              {confirmation?.title}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmation?.message}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmation?.run()}>
              {confirmation?.label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
