import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireGroupAccess } from "@/lib/api/group-route-helpers";
import { db } from "@/lib/db";
import {
  ALLOWED_LOGO_TYPES,
  getGroupById,
  MAX_LOGO_BYTES,
} from "@/lib/db/groups";
import { groups } from "@/lib/db/schema";
import { groupLogoUrl } from "@/lib/groups-shared";

type Context = { params: Promise<{ groupId: string }> };

/**
 * GET /api/groups/[groupId]/logo
 * Serve the group's logo. Public so the invite page can show it.
 */
export async function GET(_request: Request, context: Context) {
  const { groupId } = await context.params;
  const group = await getGroupById(groupId);

  if (!(group?.logoData && group.logoMimeType)) {
    return new NextResponse(null, { status: 404 });
  }

  const bytes = Buffer.from(group.logoData, "base64");
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": group.logoMimeType,
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      // SVGs can carry scripts; never let the browser run them from here
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * PUT /api/groups/[groupId]/logo
 * Upload a logo as multipart form data (field "file"). Owners and admins.
 */
export async function PUT(request: Request, context: Context) {
  try {
    const { groupId } = await context.params;
    const access = await requireGroupAccess(request, groupId, { manage: true });
    if (!access.ok) {
      return access.response;
    }

    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Upload an image in the 'file' field" },
        { status: 400 }
      );
    }
    if (!(ALLOWED_LOGO_TYPES as readonly string[]).includes(file.type)) {
      return NextResponse.json(
        { error: "Logo must be PNG, JPEG, WebP, GIF or SVG" },
        { status: 400 }
      );
    }
    if (file.size > MAX_LOGO_BYTES) {
      return NextResponse.json(
        { error: `Logo must be under ${MAX_LOGO_BYTES / 1024} KB` },
        { status: 400 }
      );
    }

    const logoData = Buffer.from(await file.arrayBuffer()).toString("base64");
    const updatedAt = new Date();
    await db
      .update(groups)
      .set({ logoData, logoMimeType: file.type, updatedAt })
      .where(eq(groups.id, groupId));

    return NextResponse.json({ logoUrl: groupLogoUrl(groupId, updatedAt) });
  } catch (error) {
    console.error("Failed to upload logo:", error);
    return NextResponse.json(
      { error: "Failed to upload logo" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/groups/[groupId]/logo
 * Remove the logo. Owners and admins.
 */
export async function DELETE(request: Request, context: Context) {
  try {
    const { groupId } = await context.params;
    const access = await requireGroupAccess(request, groupId, { manage: true });
    if (!access.ok) {
      return access.response;
    }

    await db
      .update(groups)
      .set({ logoData: null, logoMimeType: null, updatedAt: new Date() })
      .where(eq(groups.id, groupId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to remove logo:", error);
    return NextResponse.json(
      { error: "Failed to remove logo" },
      { status: 500 }
    );
  }
}
