import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { customSession, genericOAuth, jwt } from "better-auth/plugins";
import { brand } from "@/brand/config";
import { isAiGatewayManagedKeysEnabled } from "./ai-gateway/config";
import { getBaseURL } from "./base-url";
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
  jwks,
  oauthAccessTokens,
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
  oauthResources,
  sessions,
  users,
  verifications,
  workflowExecutionLogs,
  workflowExecutions,
  workflowExecutionsRelations,
  workflows,
} from "./db/schema";
import { groupLogoUrl, type SessionGroup } from "./groups-shared";
import { getMcpUrl, MCP_SCOPES } from "./mcp/config";

// Construct schema object for drizzle adapter
const schema = {
  user: users,
  session: sessions,
  account: accounts,
  verification: verifications,
  jwks,
  oauthAccessToken: oauthAccessTokens,
  oauthClient: oauthClients,
  oauthClientAssertion: oauthClientAssertions,
  oauthClientResource: oauthClientResources,
  oauthConsent: oauthConsents,
  oauthRefreshToken: oauthRefreshTokens,
  oauthResource: oauthResources,
  workflows,
  workflowExecutions,
  workflowExecutionLogs,
  workflowExecutionsRelations,
};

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

/**
 * Lets AI apps such as Claude Code connect to the MCP server. The person signs
 * in here and agrees, and the app gets a token that works only for that.
 */
function getMcpPlugins(resource: string) {
  return [
    // Signs the tokens. Sessions must not become tokens of their own.
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      loginPage: "/connect/sign-in",
      consentPage: "/connect",
      resource,
      scopes: MCP_SCOPES,
      // Most apps still register themselves. Anyone can do that under any
      // name, so the consent page says where the answer is sent.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
    }),
    // Newer apps are known by the address of a document they publish
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
  ];
}

const mcpUrl = getMcpUrl();

export const auth = betterAuth({
  baseURL: getBaseURL(),
  // Would turn a session into a token that the MCP server accepts
  disabledPaths: ["/token"],
  trustedOrigins: [...brand.trustedOrigins, "http://localhost:3000"],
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
    ...(mcpUrl ? getMcpPlugins(mcpUrl) : []),
    // Add the user's groups (with logo URLs) and the active group to the
    // get-session response
    customSession(async ({ user, session }) => {
      const rows = await listGroupsForUser(user.id);
      const groups: SessionGroup[] = rows.map((g: any) => ({
        id: g.id,
        name: g.name,
        role: g.role,
        logoUrl: g.hasLogo ? groupLogoUrl(g.id, g.updatedAt) : null,
      })) as SessionGroup[];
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
