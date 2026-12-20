import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  canManageGroup,
  getMembership,
  managedGroupIdsQuery,
} from "@/lib/db/groups";
import { apiKeys, groups } from "@/lib/db/schema";

// Generate a secure API key
function generateApiKey(): { key: string; hash: string; prefix: string } {
  const randomPart = randomBytes(24).toString("base64url");
  const key = `wfb_${randomPart}`;
  const hash = createHash("sha256").update(key).digest("hex");
  const prefix = key.slice(0, 11); // "wfb_" + first 7 chars
  return { key, hash, prefix };
}

// GET - List the user's personal API keys and keys of groups they manage
export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Personal keys plus keys of groups the user manages
    const keys = await db
      .select({
        id: apiKeys.id,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        createdAt: apiKeys.createdAt,
        lastUsedAt: apiKeys.lastUsedAt,
        groupId: apiKeys.groupId,
        groupName: groups.name,
      })
      .from(apiKeys)
      .leftJoin(groups, eq(groups.id, apiKeys.groupId))
      .where(
        or(
          and(eq(apiKeys.userId, session.user.id), isNull(apiKeys.groupId)),
          inArray(apiKeys.groupId, managedGroupIdsQuery(session.user.id))
        )
      )
      .orderBy(desc(apiKeys.createdAt));

    return NextResponse.json(keys);
  } catch (error) {
    console.error("Failed to list API keys:", error);
    return NextResponse.json(
      { error: "Failed to list API keys" },
      { status: 500 }
    );
  }
}

// POST - Create a new API key
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check if user is anonymous
    const isAnonymous =
      session.user.name === "Anonymous" ||
      session.user.email?.startsWith("temp-");

    if (isAnonymous) {
      return NextResponse.json(
        { error: "Anonymous users cannot create API keys" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const name = body.name || null;
    // Optional: create the key for a group (owners and admins only)
    const groupId: string | null =
      typeof body.groupId === "string" && body.groupId ? body.groupId : null;
    if (
      groupId &&
      !canManageGroup(await getMembership(groupId, session.user.id))
    ) {
      return NextResponse.json(
        { error: "Only group owners and admins can create group API keys" },
        { status: 403 }
      );
    }

    // Generate new API key
    const { key, hash, prefix } = generateApiKey();

    // Save to database
    const [newKey] = await db
      .insert(apiKeys)
      .values({
        userId: session.user.id,
        groupId,
        name,
        keyHash: hash,
        keyPrefix: prefix,
      })
      .returning({
        id: apiKeys.id,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        createdAt: apiKeys.createdAt,
        groupId: apiKeys.groupId,
      });

    // Return the full key only on creation (won't be shown again)
    return NextResponse.json({
      ...newKey,
      key, // Full key - only returned once!
    });
  } catch (error) {
    console.error("Failed to create API key:", error);
    return NextResponse.json(
      { error: "Failed to create API key" },
      { status: 500 }
    );
  }
}
