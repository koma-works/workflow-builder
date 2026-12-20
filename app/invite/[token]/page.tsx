"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AuthDialog } from "@/components/auth/dialog";
import { GroupLogo } from "@/components/overlays/groups-overlay";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import type { InviteInfo } from "@/lib/groups-shared";

type InviteState =
  | { status: "loading" }
  | { status: "invalid"; message: string }
  | { status: "ready"; invite: InviteInfo };

export default function InvitePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const router = useRouter();
  const { data: session, isPending, refetch } = useSession();
  const [state, setState] = useState<InviteState>({ status: "loading" });
  const [joining, setJoining] = useState(false);
  const autoJoinAttempted = useRef(false);

  // Load the invite and remember it in a cookie, so the sign up that follows
  // (email or OAuth) is allowed and joins this group
  useEffect(() => {
    const load = async () => {
      try {
        const invite = await api.group.getInvite(token);
        await api.group.rememberInvite(token);
        setState({ status: "ready", invite });
      } catch (error) {
        setState({
          status: "invalid",
          message:
            error instanceof Error
              ? error.message
              : "This invite link is invalid",
        });
      }
    };
    load();
  }, [token]);

  const join = useCallback(async () => {
    setJoining(true);
    try {
      const result = await api.group.acceptInvite(token);
      toast.success(`You're in ${result.groupName}`);
      // The session carries the user's groups, so refresh it
      await refetch();
      router.replace("/");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to join group"
      );
      setJoining(false);
    }
  }, [token, router, refetch]);

  // After signing up or in from this page, join automatically
  useEffect(() => {
    if (
      state.status === "ready" &&
      session?.user &&
      !autoJoinAttempted.current &&
      sessionStorage.getItem("pending-invite") === token
    ) {
      autoJoinAttempted.current = true;
      sessionStorage.removeItem("pending-invite");
      join();
    }
  }, [state.status, session?.user, token, join]);

  // Signed out visitors sign up or in from here (email or OAuth, which
  // redirects back to this page), then join automatically
  useEffect(() => {
    if (state.status === "ready" && !isPending && !session?.user) {
      sessionStorage.setItem("pending-invite", token);
    }
  }, [state.status, isPending, session?.user, token]);

  return (
    <div className="pointer-events-auto flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm space-y-6 rounded-lg border p-6 text-center shadow-sm">
        {state.status === "loading" && (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        )}

        {state.status === "invalid" && (
          <>
            <h1 className="font-semibold text-lg">Invite not valid</h1>
            <p className="text-muted-foreground text-sm">{state.message}</p>
            <Button onClick={() => router.replace("/")} variant="outline">
              Go to app
            </Button>
          </>
        )}

        {state.status === "ready" && (
          <>
            <div className="flex justify-center">
              <GroupLogo
                className="size-16 text-2xl"
                group={{
                  name: state.invite.groupName,
                  logoUrl: state.invite.logoUrl,
                }}
              />
            </div>
            <div className="space-y-1">
              <h1 className="font-semibold text-lg">
                Join {state.invite.groupName}
              </h1>
              <p className="text-muted-foreground text-sm">
                {state.invite.memberCount}{" "}
                {state.invite.memberCount === 1 ? "member" : "members"} share
                workflows and connections here
              </p>
            </div>

            {isPending && (
              <div className="flex justify-center">
                <Spinner />
              </div>
            )}

            {!isPending && session?.user && (
              <div className="space-y-2">
                <p className="text-muted-foreground text-xs">
                  Signed in as {session.user.email}
                </p>
                <Button className="w-full" disabled={joining} onClick={join}>
                  {joining ? <Spinner className="size-4" /> : "Join group"}
                </Button>
              </div>
            )}

            {!(isPending || session?.user) && (
              <div className="space-y-2">
                <AuthDialog allowSignUp defaultMode="signup">
                  <Button className="w-full">Create account or sign in</Button>
                </AuthDialog>
                <p className="text-muted-foreground text-xs">
                  Already have an account? Sign in and you'll be added to this
                  group too.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
