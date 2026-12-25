import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  canManageGroup,
  getMembership,
  listGroupsForUser,
} from "@/lib/db/groups";
import { createIntegration, getIntegrations } from "@/lib/db/integrations";
import type {
  IntegrationConfig,
  IntegrationType,
} from "@/lib/types/integration";

export type GetIntegrationsResponse = {
  id: string;
  name: string;
  type: IntegrationType;
  isManaged?: boolean;
  // True when the user can see/edit the credentials: the owner of a personal
  // connection, or an owner/admin of the group that owns it
  isOwner: boolean;
  // Group that owns the connection, if any
  groupId: string | null;
  groupName: string | null;
  createdAt: string;
  updatedAt: string;
  // Names of the config values that are filled in, for those who can edit them.
  // The values themselves are intentionally excluded for security
  configuredKeys?: string[];
}[];

export type CreateIntegrationRequest = {
  name?: string;
  // Create the connection for a group (requires owner/admin in that group)
  groupId?: string | null;
  type: IntegrationType;
  config: IntegrationConfig;
};

export type CreateIntegrationResponse = {
  id: string;
  name: string;
  type: IntegrationType;
  createdAt: string;
  updatedAt: string;
};

/**
 * GET /api/integrations
 * List all integrations the authenticated user can use: their own plus
 * those shared with one of their groups
 */
export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get optional type filter from query params
    const { searchParams } = new URL(request.url);
    const typeFilter = searchParams.get("type") as IntegrationType | null;

    const integrations = await getIntegrations(
      session.user.id,
      typeFilter || undefined
    );

    const userGroups = await listGroupsForUser(session.user.id);
    const groupById = new Map(userGroups.map((g) => [g.id, g]));
    const canManage = (integration: (typeof integrations)[number]) => {
      if (integration.groupId) {
        return canManageGroup(groupById.get(integration.groupId)?.role);
      }
      return integration.userId === session.user.id;
    };

    // Return integrations without config for security
    const response: GetIntegrationsResponse = integrations.map(
      (integration) => ({
        id: integration.id,
        name: integration.name,
        type: integration.type,
        isManaged: integration.isManaged ?? false,
        isOwner: canManage(integration),
        groupId: integration.groupId,
        groupName: integration.groupId
          ? (groupById.get(integration.groupId)?.name ?? null)
          : null,
        createdAt: integration.createdAt.toISOString(),
        updatedAt: integration.updatedAt.toISOString(),
        configuredKeys: canManage(integration)
          ? Object.keys(integration.config).filter(
              (key) => integration.config[key]
            )
          : undefined,
      })
    );

    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to get integrations:", error);
    return NextResponse.json(
      {
        error: "Failed to get integrations",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/integrations
 * Create a new integration
 */
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body: CreateIntegrationRequest = await request.json();

    if (!(body.type && body.config)) {
      return NextResponse.json(
        { error: "Type and config are required" },
        { status: 400 }
      );
    }

    const groupId = body.groupId || null;
    if (
      groupId &&
      !canManageGroup(await getMembership(groupId, session.user.id))
    ) {
      return NextResponse.json(
        { error: "Only group owners and admins can add group connections" },
        { status: 403 }
      );
    }

    const integration = await createIntegration(
      session.user.id,
      body.name || "",
      body.type,
      body.config,
      groupId
    );

    const response: CreateIntegrationResponse = {
      id: integration.id,
      name: integration.name,
      type: integration.type,
      createdAt: integration.createdAt.toISOString(),
      updatedAt: integration.updatedAt.toISOString(),
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to create integration:", error);
    return NextResponse.json(
      {
        error: "Failed to create integration",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
