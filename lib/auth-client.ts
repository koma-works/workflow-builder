import { customSessionClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { auth } from "./auth";

export const authClient = createAuthClient({
  baseURL:
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000",
  // Types the extra `groups` field the server adds to the session
  plugins: [customSessionClient<typeof auth>()]
});

export const { signIn, signOut, signUp, useSession } = authClient;
