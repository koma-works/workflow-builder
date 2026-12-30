"use client";

import { type FormEvent, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  MAX_SKILL_DESCRIPTION,
  MAX_SKILL_NAME,
  type Skill,
} from "@/lib/skill-file";

/** Writes a skill, or changes one */
export function SkillDialog({
  skill,
  onClose,
  onSave,
}: {
  /** Left out to add a skill */
  skill?: Skill;
  onClose: () => void;
  /** Resolves to false when it wasn't saved */
  onSave: (skill: Skill) => Promise<boolean>;
}) {
  const [name, setName] = useState(skill?.name ?? "");
  const [description, setDescription] = useState(skill?.description ?? "");
  const [instructions, setInstructions] = useState(skill?.instructions ?? "");
  const [isSaving, setIsSaving] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    if (await onSave({ name, description, instructions })) {
      onClose();
    } else {
      setIsSaving(false);
    }
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {skill ? `Edit ${skill.name}` : "New skill"}
          </DialogTitle>
          <DialogDescription>
            Tells coding agents how to do something in this repository.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={save}>
          {!skill && (
            <div className="space-y-2">
              <Label htmlFor="skill-name">Name</Label>
              <Input
                className="font-mono"
                id="skill-name"
                maxLength={MAX_SKILL_NAME}
                onChange={(event) =>
                  setName(event.target.value.toLowerCase().replace(/\s/g, "-"))
                }
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                placeholder="database-migrations"
                required
                title="Lowercase letters, numbers and single hyphens"
                value={name}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="skill-description">When to use it</Label>
            <Textarea
              aria-describedby="skill-description-help"
              id="skill-description"
              maxLength={MAX_SKILL_DESCRIPTION}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="How to change the database schema. Use this when a ticket needs a new table or column."
              required
              rows={2}
              value={description}
            />
            <p
              className="text-muted-foreground text-xs"
              id="skill-description-help"
            >
              The agent decides from this text whether to open the skill.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="skill-instructions">Instructions</Label>
            <Textarea
              className="max-h-80 min-h-48 font-mono"
              id="skill-instructions"
              onChange={(event) => setInstructions(event.target.value)}
              placeholder="Markdown, for example the steps to follow"
              required
              value={instructions}
            />
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={isSaving} type="submit">
              {skill ? "Save" : "Add skill"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
