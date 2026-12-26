"use client";

import { Hand } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  type Approval,
  type ApprovalDecision,
  type ApprovalEdits,
  type ApprovalField,
  type ApprovalItem,
  describeAction,
  describeDecline,
  describeProgress,
  describeSave,
  getConsequence,
} from "@/lib/approval-shared";
import { cn } from "@/lib/utils";

/*
  Approval gate - AX Patterns (https://axpatterns.design/patterns/approval-gate, CC BY 4.0)
  Before a run does something it cannot undo, show it and ask for a yes.

  - The question and the approve button count what is ticked ("Send 2 emails").
  - Every item starts ticked. Unticking 1 keeps the rest.
  - Preview opens the real thing under its row. Nothing runs by opening it.
  - Edit first changes the draft in place. Nothing runs until it is saved.
  - Approve never has the focus by itself, so Enter never approves by default.
*/

// Tab does something else in these, or must not leave them
const KEEPS_TAB = '[role="dialog"], [role="alertdialog"], .monaco-editor';

/**
 * Makes the element the next stop for the Tab key, once, without moving the
 * focus there by itself
 */
function useNextTabStop(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const stop = () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (ref.current?.contains(event.target as Node)) {
        stop();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Tab" ||
        event.shiftKey ||
        event.defaultPrevented ||
        document.activeElement?.closest(KEEPS_TAB)
      ) {
        return;
      }
      const target = ref.current?.querySelector<HTMLElement>("input, button");
      if (target) {
        event.preventDefault();
        target.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    return stop;
  }, [ref]);
}

function FieldEditor({
  id,
  field,
  value,
  onChange,
}: {
  id: string;
  field: ApprovalField;
  value: string;
  onChange: (value: string) => void;
}) {
  const isMissing = field.isRequired && value.trim() === "";
  const props = {
    id,
    value,
    "aria-invalid": isMissing,
    "aria-describedby": isMissing ? `${id}-error` : undefined,
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      {field.isLong ? (
        <Textarea
          {...props}
          className="max-h-60"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input {...props} onChange={(event) => onChange(event.target.value)} />
      )}
      {isMissing && (
        <p className="text-destructive text-xs" id={`${id}-error`}>
          {field.label} can't be empty
        </p>
      )}
    </div>
  );
}

function ItemPreview({
  id,
  item,
  isEditing,
  edits,
  onEdit,
}: {
  id: string;
  item: ApprovalItem;
  isEditing: boolean;
  edits: Record<string, string> | undefined;
  onEdit: (field: string, value: string) => void;
}) {
  return (
    <div className="space-y-3">
      {item.fields.map((field) => {
        const value = edits?.[field.field] ?? field.value;
        if (isEditing && field.isEditable) {
          return (
            <FieldEditor
              field={field}
              id={`${id}-${field.field}`}
              key={field.field}
              onChange={(next) => onEdit(field.field, next)}
              value={value}
            />
          );
        }
        return (
          value && (
            <dl key={field.field}>
              <dt className="text-muted-foreground text-xs">{field.label}</dt>
              <dd className="whitespace-pre-wrap break-words">{value}</dd>
            </dl>
          )
        );
      })}
    </div>
  );
}

export function ApprovalGate({
  approval: { items, status, outcome },
  context,
  maxPreviews,
  announce,
  onAnswer,
}: {
  approval: Approval;
  /** Where the question comes from, for example "Started 2 minutes ago" */
  context: string;
  /** How many previews fit on the screen at once */
  maxPreviews: number;
  /** Reads a message out politely. The region must be there before the gate. */
  announce: (message: string) => void;
  /** Rejects when the answer could not be saved */
  onAnswer: (decision: ApprovalDecision) => Promise<void>;
}) {
  const uid = useId();
  const rootRef = useRef<HTMLElement>(null);
  const [tickedIds, setTickedIds] = useState(() => items.map(({ id }) => id));
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [edits, setEdits] = useState<ApprovalEdits>({});
  const [answer, setAnswer] = useState<ApprovalDecision | null>(null);
  useNextTabStop(rootRef);

  // Someone else can answer too, so the stored answer counts
  const activeIds = outcome?.approvedIds ?? answer?.approvedIds;
  const isRunning =
    status === "running" || (answer !== null && answer.approvedIds.length > 0);
  const isLocked = status !== "waiting" || answer !== null;
  const canEdit = (item: ApprovalItem) =>
    tickedIds.includes(item.id) &&
    item.fields.some((field) => field.isEditable);
  const hasMissingField = items.some(
    ({ id, fields }) =>
      tickedIds.includes(id) &&
      fields.some(
        ({ field, isRequired }) =>
          isRequired && edits[id]?.[field]?.trim() === ""
      )
  );
  const visibleIds = openIds.slice(-maxPreviews);
  const consequence = getConsequence(items, tickedIds);

  const toggleTick = (id: string) => {
    const next = tickedIds.includes(id)
      ? tickedIds.filter((tickedId) => tickedId !== id)
      : [...tickedIds, id];
    setTickedIds(next);
    announce(`${next.length} of ${items.length} selected`);
  };

  const togglePreview = (id: string) =>
    setOpenIds(
      visibleIds.includes(id)
        ? visibleIds.filter((openId) => openId !== id)
        : [...visibleIds, id]
    );

  const startEditing = () => {
    const editable = items.filter(canEdit);
    const first =
      editable.find(({ id }) => visibleIds.includes(id)) ?? editable[0];
    if (!visibleIds.includes(first.id)) {
      togglePreview(first.id);
    }
    setIsEditing(true);
    announce("Editing");
  };

  const stopEditing = () => {
    setIsEditing(false);
    setEdits({});
    announce("Edits discarded");
  };

  const send = async (decision: ApprovalDecision) => {
    setAnswer(decision);
    try {
      await onAnswer(decision);
    } catch {
      setAnswer(null);
    }
  };

  const approve = () =>
    send({
      approvedIds: tickedIds,
      edits: Object.fromEntries(
        Object.entries(edits).filter(([id]) => tickedIds.includes(id))
      ),
    });

  // The person asked for the editor, so the focus goes there
  useEffect(() => {
    if (isEditing) {
      rootRef.current
        ?.querySelector<HTMLElement>("li [role=region] :is(input, textarea)")
        ?.focus();
    }
  }, [isEditing]);

  return (
    <section
      aria-labelledby={`${uid}-question`}
      className="flex min-h-0 flex-col text-sm"
      ref={rootRef}
    >
      <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
        {isRunning ? (
          "Working"
        ) : (
          <span className="flex items-center gap-1.5 font-medium text-warning">
            <Hand aria-hidden="true" className="size-3.5" />
            Waiting for you
          </span>
        )}
        <span aria-hidden="true">·</span>
        <span className="truncate">{context}</span>
      </p>
      <h3 className="mt-1 font-semibold text-base" id={`${uid}-question`}>
        {isRunning
          ? describeProgress(items, activeIds ?? [])
          : `${describeAction(items, tickedIds)}?`}
      </h3>

      <ul className="mt-3 min-h-0 divide-y overflow-y-auto rounded-md border">
        {items.map((item) => {
          const isOpen = visibleIds.includes(item.id);
          const isTicked = (activeIds ?? tickedIds).includes(item.id);
          const previewId = `${uid}-${item.id}`;
          const label = (
            <span
              className={cn(
                "min-w-0 break-words",
                !isTicked && "text-muted-foreground line-through"
              )}
            >
              {item.label}
            </span>
          );
          return (
            <li key={item.id}>
              <div className="flex items-center gap-2 pr-1 pl-3">
                {items.length > 1 ? (
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
                    <input
                      checked={isTicked}
                      className="size-4 shrink-0 accent-primary"
                      disabled={isLocked}
                      onChange={() => toggleTick(item.id)}
                      type="checkbox"
                    />
                    {label}
                  </label>
                ) : (
                  <div className="flex min-h-11 min-w-0 flex-1 items-center py-2">
                    {label}
                  </div>
                )}
                <Button
                  aria-controls={previewId}
                  aria-expanded={isOpen}
                  aria-label={`Preview ${item.label}`}
                  className="min-h-11 text-muted-foreground"
                  onClick={() => togglePreview(item.id)}
                  type="button"
                  variant="ghost"
                >
                  {isOpen ? "Hide" : "Preview"}
                </Button>
              </div>
              {/* biome-ignore lint/a11y/useSemanticElements: a section would add a landmark per row */}
              <div
                aria-label={`Preview of ${item.label}`}
                className="border-t bg-muted/50 px-3 py-3"
                hidden={!isOpen}
                id={previewId}
                role="region"
              >
                <ItemPreview
                  edits={(outcome?.edits ?? edits)[item.id]}
                  id={previewId}
                  isEditing={isEditing && !isLocked && isTicked}
                  item={item}
                  onEdit={(field, value) =>
                    setEdits((current) => ({
                      ...current,
                      [item.id]: { ...current[item.id], [field]: value },
                    }))
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>

      {!isRunning && (
        <>
          <p
            className={cn(
              "mt-3",
              consequence.isFinal ? "text-warning" : "text-muted-foreground"
            )}
          >
            {consequence.text}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              className="min-h-11 max-md:flex-1"
              disabled={isLocked || tickedIds.length === 0 || hasMissingField}
              onClick={approve}
              type="button"
            >
              {isEditing
                ? describeSave(items, tickedIds)
                : describeAction(items, tickedIds)}
            </Button>
            {(isEditing || items.some(canEdit)) && (
              <Button
                className="min-h-11"
                disabled={isLocked}
                onClick={isEditing ? stopEditing : startEditing}
                type="button"
                variant="outline"
              >
                {isEditing ? "Discard edits" : "Edit first"}
              </Button>
            )}
            <Button
              className="min-h-11"
              disabled={isLocked}
              onClick={() => send({ approvedIds: [], edits: {} })}
              type="button"
              variant="ghost"
            >
              {describeDecline(items)}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
