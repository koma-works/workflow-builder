"use client";

import { useAtomValue, useSetAtom } from "jotai";
import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  integrationIdsAtom,
  integrationsLoadedAtom,
} from "@/lib/integrations-store";
import {
  getBlankRequiredLabels,
  getEmptyRequiredFields,
  getNodeName,
  getNodeReferences,
} from "@/lib/single-node-run";
import {
  singleNodeRunRequestAtom,
  type WorkflowNode,
} from "@/lib/workflow-store";
import { findActionById } from "@/plugins";
import { Overlay } from "./overlay";
import { useOverlay } from "./overlay-provider";
import type { OverlayComponentProps } from "./types";

type RunNodeOverlayProps = OverlayComponentProps<{
  node: WorkflowNode;
  /** All nodes of the workflow, to name the steps that values come from */
  nodes: WorkflowNode[];
}>;

function getInitialPayload(node: WorkflowNode): string {
  const mockRequest = node.data.config?.webhookMockRequest;
  return typeof mockRequest === "string" && mockRequest.trim()
    ? mockRequest
    : "{}";
}

function parsePayload(payload: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(payload);
    return typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function useIsConnectionMissing(node: WorkflowNode): boolean {
  const integrationIds = useAtomValue(integrationIdsAtom);
  const integrationsLoaded = useAtomValue(integrationsLoadedAtom);
  const { actionType, integrationId } = node.data.config ?? {};

  const needsConnection =
    actionType === "Database Query" ||
    findActionById(actionType as string | undefined) !== undefined;

  return (
    integrationsLoaded &&
    needsConnection &&
    !integrationIds.has(integrationId as string)
  );
}

function RunNotices({ node }: { node: WorkflowNode }) {
  const isConnectionMissing = useIsConnectionMissing(node);
  const actionType = node.data.config?.actionType;
  const hasEffects =
    node.data.type === "action" &&
    actionType !== "Condition" &&
    actionType !== "Data Mapper";

  return (
    <>
      {hasEffects && (
        <Alert>
          <AlertTriangle />
          <AlertDescription>
            This step runs for real. It can change data in connected services or
            start paid work, just like in a full run.
          </AlertDescription>
        </Alert>
      )}
      {isConnectionMissing && (
        <Alert>
          <AlertTriangle />
          <AlertDescription>
            This step has no connection that you can use, so it will probably
            fail.
          </AlertDescription>
        </Alert>
      )}
      {node.data.enabled === false && (
        <p className="text-muted-foreground text-sm">
          This step is disabled, so full runs skip it. It will still run now.
        </p>
      )}
    </>
  );
}

/**
 * Asks for the values that one step needs and runs only that step
 */
export function RunNodeOverlay({
  overlayId,
  node,
  nodes,
}: RunNodeOverlayProps) {
  const { closeAll } = useOverlay();
  const requestRun = useSetAtom(singleNodeRunRequestAtom);

  const references = getNodeReferences(node, nodes);
  const emptyFields = getEmptyRequiredFields(node);
  const isWebhook = node.data.config?.triggerType === "Webhook";
  const isTrigger = node.data.type === "trigger";
  const isCondition = node.data.config?.actionType === "Condition";
  const needsPayload = isTrigger && isWebhook;
  const needsInput =
    needsPayload || references.length > 0 || emptyFields.length > 0;

  const [referenceValues, setReferenceValues] = useState<
    Record<string, string>
  >(() => Object.fromEntries(references.map((r) => [r.reference, ""])));
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(emptyFields.map((f) => [f.key, f.defaultValue ?? ""]))
  );
  const [payload, setPayload] = useState(() => getInitialPayload(node));
  const [error, setError] = useState<string | null>(null);

  const handleRun = () => {
    const input = needsPayload ? parsePayload(payload) : {};
    if (!input) {
      setError("The payload must be a JSON object.");
      return;
    }

    const request = { nodeId: node.id, referenceValues, fieldValues, input };
    const blankLabels = getBlankRequiredLabels(node, request);
    if (blankLabels.length > 0) {
      setError(`Required and still empty: ${blankLabels.join(", ")}.`);
      return;
    }

    closeAll();
    requestRun(request);
  };

  return (
    <Overlay
      actions={[
        { label: "Cancel", variant: "outline", onClick: closeAll },
        { label: "Run Step", onClick: handleRun },
      ]}
      className="max-h-[80vh]"
      description="Only this step runs. Nothing connected after it will start."
      overlayId={overlayId}
      title={`Run "${getNodeName(node)}"`}
    >
      <div className="space-y-5">
        <RunNotices node={node} />

        {references.length > 0 && (
          <div className="space-y-4">
            <p className="text-muted-foreground text-sm">
              Earlier steps won't run, so enter the values this step takes from
              them.
              {isCondition &&
                ' Numbers, true, false and JSON are read as such. Put quotes around a number to compare it as text, for example "42".'}
            </p>
            {references.map(({ reference, label, usedIn }, index) => (
              <div className="space-y-2" key={reference}>
                <Label htmlFor={`run-reference-${index}`}>{label}</Label>
                <Textarea
                  className="max-h-48 min-h-9"
                  id={`run-reference-${index}`}
                  onChange={(e) =>
                    setReferenceValues((prev) => ({
                      ...prev,
                      [reference]: e.target.value,
                    }))
                  }
                  rows={1}
                  value={referenceValues[reference]}
                />
                <p className="text-muted-foreground text-xs">
                  Used in {usedIn.join(", ")}
                </p>
              </div>
            ))}
          </div>
        )}

        {emptyFields.length > 0 && (
          <div className="space-y-4">
            <p className="text-muted-foreground text-sm">
              These required settings are empty. What you enter here is used for
              this run only.
            </p>
            {emptyFields.map((field) => {
              const FieldInput =
                field.type === "template-textarea" ? Textarea : Input;
              return (
                <div className="space-y-2" key={field.key}>
                  <Label htmlFor={`run-field-${field.key}`}>
                    {field.label}
                  </Label>
                  <FieldInput
                    id={`run-field-${field.key}`}
                    onChange={(
                      e: React.ChangeEvent<
                        HTMLInputElement | HTMLTextAreaElement
                      >
                    ) =>
                      setFieldValues((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    value={fieldValues[field.key]}
                  />
                </div>
              );
            })}
          </div>
        )}

        {needsPayload && (
          <div className="space-y-2">
            <Label htmlFor="run-payload">Webhook payload (JSON)</Label>
            <Textarea
              className="max-h-64 min-h-32 font-mono"
              id="run-payload"
              onChange={(e) => setPayload(e.target.value)}
              value={payload}
            />
          </div>
        )}

        {!needsInput && (
          <p className="text-muted-foreground text-sm">
            {isTrigger
              ? "This trigger takes no input. The run records its output and stops."
              : "This step needs no input."}
          </p>
        )}

        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
      </div>
    </Overlay>
  );
}
