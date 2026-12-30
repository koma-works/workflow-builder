"use client";

import { Download, Pencil } from "lucide-react";
import { useState } from "react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLoad } from "@/hooks/use-load";
import { toText } from "@/lib/projects/read-uploads";
import type {
  AddedFile,
  AddedFileContent,
  AddedFileDetails,
} from "@/lib/projects-shared";
import { parseSkill, type Skill } from "@/lib/skill-file";
import { LoadState } from "./load-state";

const MARKDOWN = /\.(md|markdown)$/i;
const MAX_SHOWN = 200_000;
const FRONT_MATTER = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/;

function download({ path, content }: AddedFileContent) {
  const bytes = Uint8Array.from(atob(content), (char) => char.charCodeAt(0));
  // No type, so that the browser never opens it as a page of this app
  const url = URL.createObjectURL(
    new Blob([bytes], { type: "application/octet-stream" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = path.split("/").pop() ?? path;
  link.click();
  URL.revokeObjectURL(url);
}

function Content({ path, content }: AddedFileContent) {
  const text = toText(content);
  // Text never has this character, other formats nearly always do
  if (text.includes("\0")) {
    return (
      <p className="text-muted-foreground text-sm">
        This isn't a text file. Download it to see it.
      </p>
    );
  }
  const shown = text.slice(0, MAX_SHOWN);
  return (
    <>
      {MARKDOWN.test(path) ? (
        <Markdown>{shown.replace(FRONT_MATTER, "")}</Markdown>
      ) : (
        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
          {shown}
        </pre>
      )}
      {text.length > MAX_SHOWN && (
        <p className="mt-4 text-muted-foreground text-sm">
          Only the first part is shown. Download it to see the rest.
        </p>
      )}
    </>
  );
}

function Contents({ file }: { file: AddedFileDetails }) {
  // SKILL.md first
  const [path, setPath] = useState(
    file.contents.find((content) => content.path === "SKILL.md")?.path ??
      file.contents[0].path
  );
  const selected = file.contents.find((content) => content.path === path);
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-1">
        {file.contents.length > 1 &&
          file.contents.map((content) => (
            <Button
              aria-pressed={content.path === path}
              className="font-mono text-xs"
              key={content.path}
              onClick={() => setPath(content.path)}
              size="sm"
              variant={content.path === path ? "secondary" : "ghost"}
            >
              {content.path}
            </Button>
          ))}
      </div>
      {selected && (
        <>
          <div className="max-h-[55dvh] overflow-y-auto rounded-lg border p-4">
            <Content {...selected} />
          </div>
          <Button
            onClick={() => download(selected)}
            size="sm"
            variant="outline"
          >
            <Download />
            Download
          </Button>
        </>
      )}
    </div>
  );
}

/** Shows what is in an added file or skill */
export function AddedFileDialog({
  file,
  load,
  onEdit,
  onClose,
}: {
  file: AddedFile;
  load: () => Promise<AddedFileDetails>;
  /** Left out when the user can't change it */
  onEdit?: (skill: Skill) => void;
  onClose: () => void;
}) {
  const { data, error, isLoading, reload } = useLoad(file.id, load);
  // A skill with more files is changed by uploading it again
  const canEdit =
    onEdit && data?.kind === "skill" && data.contents.length === 1;

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="break-all">{file.name}</DialogTitle>
          <DialogDescription>
            {file.description || "Agents can read this file"}
          </DialogDescription>
        </DialogHeader>
        {data ? (
          <Contents file={data} />
        ) : (
          <LoadState error={isLoading ? null : error} onRetry={reload} />
        )}
        {canEdit && (
          <Button
            className="w-fit"
            onClick={() => onEdit(parseSkill(toText(data.contents[0].content)))}
            size="sm"
            variant="outline"
          >
            <Pencil />
            Edit
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
