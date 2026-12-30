"use client";

import { useState } from "react";
import { brand } from "@/brand/config";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { RUN_SCOPE } from "@/lib/mcp/config";
import type { ConnectRequest } from "@/lib/mcp/connect-request";

/** Sends the answer, and returns the address of the app to go back to */
async function sendAnswer(
  accept: boolean,
  { query, scopes }: ConnectRequest,
  canRun: boolean
): Promise<string> {
  const response = await fetch("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      accept,
      scope: scopes.filter((scope) => canRun || scope !== RUN_SCOPE).join(" "),
      oauth_query: query,
    }),
  });
  const answer = (await response.json().catch(() => ({}))) as { url?: string };
  if (!(response.ok && answer.url)) {
    throw new Error("The request is no longer valid");
  }
  return answer.url;
}

/** Asks the person whether an AI app may act as them */
export function ConnectConsent({
  email,
  request,
}: {
  email: string;
  request: ConnectRequest;
}) {
  const [canRun, setCanRun] = useState(request.asksToRun);
  const [status, setStatus] = useState<
    "asking" | "sending" | "failed" | "done"
  >("asking");

  const answer = async (accept: boolean) => {
    setStatus("sending");
    try {
      const url = await sendAnswer(accept, request, canRun);
      // An app on this computer can leave the page open
      setStatus("done");
      window.location.assign(url);
    } catch {
      setStatus("failed");
    }
  };

  if (status === "done") {
    return (
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="display text-2xl">Back to your app</CardTitle>
          <CardDescription>You can close this page.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="display text-2xl">
          Let "{request.clientName}" use {brand.title}?
        </CardTitle>
        <CardDescription>
          It acts as you, {email}, in the group you are working in.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex items-start gap-3">
          <Checkbox checked disabled id="can-read" />
          <Label className="block font-normal leading-snug" htmlFor="can-read">
            Read projects, tickets, saved notes, files and skills, diagrams,
            workflows and their runs
          </Label>
        </div>
        {request.asksToRun && (
          <div className="flex items-start gap-3">
            <Checkbox
              checked={canRun}
              id="can-run"
              onCheckedChange={(checked) => setCanRun(checked === true)}
            />
            <Label className="block font-normal leading-snug" htmlFor="can-run">
              Start workflows that you may run. Steps that ask first still wait
              for a person here.
            </Label>
          </div>
        )}
        <p className="text-muted-foreground">
          The app chose its name itself.{" "}
          {request.clientHost && (
            <>
              It comes from <strong>{request.clientHost}</strong>.{" "}
            </>
          )}
          Your answer goes to{" "}
          <strong className="wrap-anywhere">{request.returnsTo}</strong>. Agree
          only if you just started this from your own app.
        </p>
        {status === "failed" && (
          <p className="text-destructive" role="alert">
            This request is no longer valid. Go back to your app and connect it
            again.
          </p>
        )}
      </CardContent>
      <CardFooter className="gap-2">
        <Button
          className="flex-1"
          disabled={status === "sending"}
          onClick={() => answer(false)}
          variant="outline"
        >
          Cancel
        </Button>
        <Button
          className="flex-1"
          disabled={status === "sending"}
          onClick={() => answer(true)}
        >
          {status === "sending" ? <Spinner className="size-4" /> : "Connect"}
        </Button>
      </CardFooter>
    </Card>
  );
}
