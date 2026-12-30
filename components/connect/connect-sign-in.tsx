"use client";

import { useEffect } from "react";
import { AuthDialog } from "@/components/auth/dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/lib/auth-client";

/** The app's request as it was before this page, to go on after the sign-in */
function getAuthorizeUrl(): string {
  const params = new URLSearchParams(window.location.search);
  for (const name of new Set(params.keys())) {
    if (name === "sig" || name === "exp" || name.startsWith("ba_")) {
      params.delete(name);
    }
  }
  // They have just signed in. Asking again would lead back to this page.
  const prompt = params.get("prompt")?.replace("login", "").trim();
  params.delete("prompt");
  params.delete("max_age");
  if (prompt) {
    params.set("prompt", prompt);
  }
  return `/api/auth/oauth2/authorize?${params}`;
}

/** Sign-in for a person whose AI app wants to connect */
export function ConnectSignIn() {
  const { data: session, isPending } = useSession();

  useEffect(() => {
    if (session?.user) {
      window.location.replace(getAuthorizeUrl());
    }
  }, [session?.user]);

  if (isPending || session?.user) {
    return <Spinner className="size-6" />;
  }
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="display text-2xl">
          Sign in to connect your app
        </CardTitle>
        <CardDescription>
          After that you choose what the app may do.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <AuthDialog defaultOpen>
          <Button className="w-full">Sign in</Button>
        </AuthDialog>
      </CardFooter>
    </Card>
  );
}
