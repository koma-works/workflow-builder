import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { customSession, genericOAuth } from "better-auth/plugins";
import { isAiGatewayManagedKeysEnabled } from "./ai-gateway/config";
import { db } from "./db";
import {
  addUserToGroup,
  countUsers,
  getGroupByInviteToken,
  INVITE_COOKIE_NAME,
  listGroupsForUser,
  resolveActiveGroupId,
  setActiveGroup,
} from "./db/groups";
import {
  accounts,
  sessions,
  users,
  verifications,
  workflowExecutionLogs,
  workflowExecutions,
  workflowExecutionsRelations,
  workflows,
} from "./db/schema";
import { groupLogoUrl, type SessionGroup } from "./groups-shared";

// Construct schema object for drizzle adapter
const schema = {
  user: users,
  session: sessions,
  account: accounts,
  verification: verifications,
  workflows,
  workflowExecutions,
  workflowExecutionLogs,
  workflowExecutionsRelations,
};

// Determine the base URL for authentication
// This supports Vercel Preview deployments with dynamic URLs
function getBaseURL() {
  // Priority 1: Explicit BETTER_AUTH_URL (set manually for production/dev)
  if (process.env.BETTER_AUTH_URL) {
    return process.env.BETTER_AUTH_URL;
  }

  // Priority 2: NEXT_PUBLIC_APP_URL
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }

  // Priority 3: Check if we're on Vercel (for preview deployments)
  if (process.env.VERCEL_URL) {
    // VERCEL_URL doesn't include protocol, so add it
    // Use https for Vercel deployments (both production and preview)
    return `https://${process.env.VERCEL_URL}`;
  }

  // Fallback: Local development
  return "http://localhost:3000";
}

type HookContext = {
  getCookie?: (key: string) => string | null | undefined;
  headers?: Headers;
} | null;

/**
 * Read the pending invite token. The invite page stores it in an httpOnly
 * cookie before sign up, so it is present for both email sign up and the
 * OAuth callback.
 */
function getInviteToken(ctx: HookContext): string | null {
  const fromHelper = ctx?.getCookie?.(INVITE_COOKIE_NAME);
  if (fromHelper) {
    return fromHelper;
  }
  const cookieHeader = ctx?.headers?.get("cookie");
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === INVITE_COOKIE_NAME) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

// Build plugins array conditionally
const plugins = [
  ...(process.env.VERCEL_CLIENT_ID
    ? [
        genericOAuth({
          config: [
            {
              providerId: "vercel",
              clientId: process.env.VERCEL_CLIENT_ID,
              clientSecret: process.env.VERCEL_CLIENT_SECRET || "",
              authorizationUrl: "https://vercel.com/oauth/authorize",
              tokenUrl: "https://api.vercel.com/login/oauth/token",
              userInfoUrl: "https://api.vercel.com/login/oauth/userinfo",
              // Include read-write:team scope when AI Gateway User Keys is enabled
              // This grants APIKey and APIKeyAiGateway permissions for creating user keys
              scopes: isAiGatewayManagedKeysEnabled()
                ? ["openid", "email", "profile", "read-write:team"]
                : ["openid", "email", "profile"],
              discoveryUrl: undefined,
              pkce: true,
              getUserInfo: async (tokens) => {
                const response = await fetch(
                  "https://api.vercel.com/login/oauth/userinfo",
                  {
                    headers: {
                      Authorization: `Bearer ${tokens.accessToken}`,
                    },
                  }
                );
                const profile = await response.json();
                console.log("[Vercel OAuth] userinfo response:", profile);
                return {
                  id: profile.sub,
                  email: profile.email,
                  name: profile.name ?? profile.preferred_username,
                  emailVerified: profile.email_verified ?? true,
                  image: profile.picture,
                };
              },
            },
          ],
        }),
      ]
    : []),
];

export const auth = betterAuth({
  baseURL: getBaseURL(),
  trustedOrigins: [
    "https://workflow.komaworks.dev",
    "https://workflow.konsa.ee",
    "http://localhost:3000",
  ],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID || "",
      clientSecret: process.env.GITHUB_CLIENT_SECRET || "",
      enabled: !!process.env.GITHUB_CLIENT_ID,
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
      enabled: !!process.env.GOOGLE_CLIENT_ID,
    },
  },
  plugins: [
    ...plugins,
    // Add the user's groups (with logo URLs) and the active group to the
    // get-session response
    customSession(async ({ user, session }) => {
      const rows = await listGroupsForUser(user.id);
      const groups: SessionGroup[] = rows.map((g) => ({
        id: g.id,
        name: g.name,
        role: g.role,
        logoUrl: g.hasLogo ? groupLogoUrl(g.id, g.updatedAt) : null,
      }));
      const activeGroupId = await resolveActiveGroupId(
        user.id,
        groups.map((g) => g.id)
      );
      return { user, session, groups, activeGroupId };
    }),
  ],
  databaseHooks: {
    user: {
      create: {
        // Registration is invite-only: a new account needs a valid group
        // invite token. The very first account is allowed so the instance can
        // be bootstrapped.
        before: async (_user, ctx) => {
          const token = getInviteToken(ctx as HookContext);
          if (token && (await getGroupByInviteToken(token))) {
            return;
          }
          if ((await countUsers()) === 0) {
            return;
          }
          throw new APIError("FORBIDDEN", {
            message:
              "Registration is invite only. Ask a group admin for an invite link.",
          });
        },
        after: async (user, ctx) => {
          const token = getInviteToken(ctx as HookContext);
          if (!token) {
            return;
          }
          const group = await getGroupByInviteToken(token);
          if (group) {
            await addUserToGroup(group.id, user.id);
            await setActiveGroup(user.id, group.id);
          }
        },
      },
    },
  },
});
