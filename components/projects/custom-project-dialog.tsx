"use client";

import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api-client";
import type { Project } from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";

const MAX_SUGGESTED_KEY = 4;
const NOT_KEY_CHARACTERS = /[^A-Z0-9]/g;
const WORD_SEPARATORS = /\s+/;
const LEADING_DIGITS = /^\d+/;

/** "Web shop" becomes WS, "Website" becomes WEBS */
export function suggestKey(name: string): string {
  const words = name.toUpperCase().split(WORD_SEPARATORS).filter(Boolean);
  const text =
    words.length > 1 ? words.map((word) => word[0]).join("") : (words[0] ?? "");
  return text
    .replace(NOT_KEY_CHARACTERS, "")
    .replace(LEADING_DIGITS, "")
    .slice(0, MAX_SUGGESTED_KEY);
}

/** Adds a project that only exists in this app, or renames it */
export function CustomProjectDialog({
  project,
  onClose,
  onSaved,
}: {
  /** Left out to add a project */
  project?: Project;
  onClose: () => void;
  onSaved: (project: Project) => void;
}) {
  const [name, setName] = useState(project?.name ?? "");
  // Follows the name until the user types a key
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const key = typedKey ?? suggestKey(name);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      if (project) {
        await api.project.rename(project.key, name);
        onSaved({ ...project, name });
      } else {
        onSaved(await api.project.create({ name, key }));
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
      setIsSaving(false);
    }
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {project ? "Rename project" : "New custom project"}
          </DialogTitle>
          <DialogDescription>
            {project
              ? "The key stays the same, because its tickets use it."
              : "A project for work that isn't in Jira, with its own tickets and repositories."}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={save}>
          <div className="space-y-2">
            <Label htmlFor="project-name">Name</Label>
            <Input
              id="project-name"
              maxLength={255}
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </div>
          {!project && (
            <div className="space-y-2">
              <Label htmlFor="project-key">Key</Label>
              <Input
                aria-describedby="project-key-help"
                className="font-mono"
                id="project-key"
                maxLength={10}
                onChange={(event) =>
                  setTypedKey(event.target.value.toUpperCase())
                }
                pattern="[A-Z][A-Z0-9_]+"
                required
                title="2 to 10 letters or numbers, starting with a letter"
                value={key}
              />
              <p
                className="text-muted-foreground text-xs"
                id="project-key-help"
              >
                Tickets are numbered with it, such as {key || "APP"}-1. It can't
                be changed later.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={isSaving} type="submit">
              {project ? "Save" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
