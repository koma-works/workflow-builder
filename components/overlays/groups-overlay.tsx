"use client";

import {
  ChevronRight,
  Copy,
  ImagePlus,
  LogOut,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import type {
  GroupDetails,
  GroupMemberInfo,
  GroupRole,
  GroupSummary,
} from "@/lib/groups-shared";
import { cn } from "@/lib/utils";
import { ConfirmOverlay } from "./confirm-overlay";
import { Overlay } from "./overlay";
import { useOverlay } from "./overlay-provider";

const MAX_LOGO_BYTES = 512 * 1024;
const LOGO_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";

export function GroupLogo({
  group,
  className,
}: {
  group: { name: string; logoUrl: string | null };
  className?: string;
}) {
  if (group.logoUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: served from our API, no next/image loader needed
      <img
        alt={`${group.name} logo`}
        className={cn("size-6 rounded object-contain", className)}
        height={24}
        src={group.logoUrl}
        width={24}
      />
    );
  }
  return (
    <div
      className={cn(
        "flex size-6 items-center justify-center rounded bg-muted font-medium text-muted-foreground text-xs",
        className
      )}
    >
      {group.name.charAt(0).toUpperCase()}
    </div>
  );
}

const canManage = (role: GroupRole) => role === "owner" || role === "admin";

/**
 * Create a new group. Pushed from GroupsOverlay.
 */
function CreateGroupOverlay({
  overlayId,
  onCreated,
}: {
  overlayId: string;
  onCreated: (group: GroupSummary) => void;
}) {
  const { pop } = useOverlay();
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error("Enter a group name");
      return;
    }
    setCreating(true);
    try {
      const group = await api.group.create(name.trim());
      onCreated(group);
      toast.success("Group created");
      pop();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to create group"
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <Overlay
      actions={[{ label: "Create", onClick: handleCreate, loading: creating }]}
      overlayId={overlayId}
      title="Create Group"
    >
      <p className="mb-4 text-muted-foreground text-sm">
        Groups let you share workflows and connections with other people. You
        become the group's owner.
      </p>
      <div className="space-y-2">
        <Label htmlFor="group-name">Name</Label>
        <Input
          id="group-name"
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Marketing team"
          value={name}
        />
      </div>
    </Overlay>
  );
}

function MemberRow({
  member,
  selfId,
  manage,
  isOwner,
  onChangeRole,
  onRemove,
}: {
  member: GroupMemberInfo;
  selfId: string | undefined;
  manage: boolean;
  isOwner: boolean;
  onChangeRole: (userId: string, role: GroupRole) => void;
  onRemove: (userId: string, label: string) => void;
}) {
  const label = member.name || member.email || "User";
  const isSelf = member.userId === selfId;
  const canTouch = manage && (isOwner || member.role !== "owner");
  const canEditRole = canTouch && !isSelf;
  const canRemove = isSelf || canTouch;

  return (
    <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-sm">
          {label}
          {isSelf && <span className="text-muted-foreground"> (you)</span>}
        </p>
        {member.email && member.name && (
          <p className="truncate text-muted-foreground text-xs">
            {member.email}
          </p>
        )}
      </div>
      {canEditRole ? (
        <Select
          onValueChange={(value) =>
            onChangeRole(member.userId, value as GroupRole)
          }
          value={member.role}
        >
          <SelectTrigger className="h-7 w-[110px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {isOwner && <SelectItem value="owner">Owner</SelectItem>}
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="member">Member</SelectItem>
          </SelectContent>
        </Select>
      ) : (
        <span className="text-muted-foreground text-xs capitalize">
          {member.role}
        </span>
      )}
      {canRemove && (
        <Button
          className="size-7"
          onClick={() => onRemove(member.userId, label)}
          size="icon"
          title={isSelf ? "Leave group" : "Remove member"}
          variant="outline"
        >
          {isSelf ? (
            <LogOut className="size-3" />
          ) : (
            <Trash2 className="size-3" />
          )}
        </Button>
      )}
    </div>
  );
}

/**
 * Manage one group: name, logo, invite link and members.
 */
function GroupDetailsOverlay({
  overlayId,
  groupId,
  onChanged,
}: {
  overlayId: string;
  groupId: string;
  onChanged: () => void;
}) {
  const { push, pop } = useOverlay();
  const { data: session } = useSession();
  const [group, setGroup] = useState<GroupDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [rotating, setRotating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const details = await api.group.getById(groupId);
      setGroup(details);
      setName(details.name);
    } catch (error) {
      console.error("Failed to load group:", error);
      toast.error("Failed to load group");
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    await load();
    onChanged();
  };

  const handleRename = async () => {
    if (!(group && name.trim()) || name.trim() === group.name) {
      return;
    }
    setSavingName(true);
    try {
      await api.group.rename(group.id, name.trim());
      toast.success("Group renamed");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Rename failed");
    } finally {
      setSavingName(false);
    }
  };

  const handleLogoSelected = async (file: File | undefined) => {
    if (!(file && group)) {
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("Logo must be under 512 KB");
      return;
    }
    setUploading(true);
    try {
      await api.group.uploadLogo(group.id, file);
      toast.success("Logo updated");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemoveLogo = async () => {
    if (!group) {
      return;
    }
    try {
      await api.group.removeLogo(group.id);
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to remove logo"
      );
    }
  };

  const copyInvite = () => {
    if (group?.inviteUrl) {
      navigator.clipboard.writeText(group.inviteUrl);
      toast.success("Invite link copied");
    }
  };

  const rotateInvite = () => {
    if (!group) {
      return;
    }
    push(ConfirmOverlay, {
      title: "Reset invite link",
      message:
        "The current invite link will stop working. Anyone who hasn't joined yet will need the new link.",
      confirmLabel: "Reset link",
      onConfirm: async () => {
        setRotating(true);
        try {
          const { inviteUrl } = await api.group.rotateInvite(group.id);
          setGroup((prev) => (prev ? { ...prev, inviteUrl } : prev));
          toast.success("Invite link reset");
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Failed to reset link"
          );
        } finally {
          setRotating(false);
        }
      },
    });
  };

  const changeRole = async (userId: string, role: GroupRole) => {
    if (!group) {
      return;
    }
    try {
      await api.group.setMemberRole(group.id, userId, role);
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to change role"
      );
    }
  };

  const removeMember = (userId: string, label: string) => {
    if (!group) {
      return;
    }
    const isSelf = userId === session?.user?.id;
    push(ConfirmOverlay, {
      title: isSelf ? "Leave group" : "Remove member",
      message: isSelf
        ? `You'll lose access to workflows and connections shared with ${group.name}.`
        : `${label} will lose access to workflows and connections shared with ${group.name}.`,
      confirmLabel: isSelf ? "Leave" : "Remove",
      confirmVariant: "destructive" as const,
      destructive: true,
      onConfirm: async () => {
        try {
          await api.group.removeMember(group.id, userId);
          if (isSelf) {
            onChanged();
            pop();
            return;
          }
          await refresh();
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Failed to remove member"
          );
        }
      },
    });
  };

  const deleteGroup = () => {
    if (!group) {
      return;
    }
    push(ConfirmOverlay, {
      title: "Delete group",
      message: `Delete ${group.name}? Members lose access to everything shared with it. The workflows and connections themselves are kept by their owners.`,
      confirmLabel: "Delete group",
      confirmVariant: "destructive" as const,
      destructive: true,
      onConfirm: async () => {
        try {
          await api.group.delete(group.id);
          toast.success("Group deleted");
          onChanged();
          pop();
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Failed to delete group"
          );
        }
      },
    });
  };

  if (loading || !group) {
    return (
      <Overlay overlayId={overlayId} title="Group">
        <div className="flex items-center justify-center py-8">
          {loading ? <Spinner /> : <p className="text-sm">Group not found</p>}
        </div>
      </Overlay>
    );
  }

  const manage = canManage(group.role);
  const isOwner = group.role === "owner";
  const selfId = session?.user?.id;

  return (
    <Overlay
      actions={[
        ...(isOwner
          ? [
              {
                label: "Delete group",
                variant: "destructive" as const,
                onClick: deleteGroup,
              },
            ]
          : []),
        { label: "Done", onClick: pop },
      ]}
      overlayId={overlayId}
      title={group.name}
    >
      <div className="space-y-6">
        {/* Logo and name */}
        <div className="flex items-center gap-4">
          <GroupLogo className="size-14 text-lg" group={group} />
          {manage && (
            <div className="flex flex-wrap gap-2">
              <input
                accept={LOGO_ACCEPT}
                className="hidden"
                onChange={(e) => handleLogoSelected(e.target.files?.[0])}
                ref={fileInputRef}
                type="file"
              />
              <Button
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                size="sm"
                variant="outline"
              >
                {uploading ? (
                  <Spinner className="size-3" />
                ) : (
                  <ImagePlus className="size-4" />
                )}
                {group.logoUrl ? "Change logo" : "Upload logo"}
              </Button>
              {group.logoUrl && (
                <Button onClick={handleRemoveLogo} size="sm" variant="ghost">
                  Remove
                </Button>
              )}
            </div>
          )}
        </div>

        {manage && (
          <div className="space-y-2">
            <Label htmlFor="group-rename">Name</Label>
            <div className="flex gap-2">
              <Input
                id="group-rename"
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                value={name}
              />
              <Button
                disabled={savingName || name.trim() === group.name}
                onClick={handleRename}
                variant="outline"
              >
                {savingName ? <Spinner className="size-3" /> : "Save"}
              </Button>
            </div>
          </div>
        )}

        {/* Invite link */}
        {manage && group.inviteUrl && (
          <div className="space-y-2">
            <Label>Invite link</Label>
            <p className="text-muted-foreground text-xs">
              New users can only register through an invite link. People who
              already have an account join this group by opening it.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-muted px-2 py-1.5 font-mono text-xs">
                {group.inviteUrl}
              </code>
              <Button
                onClick={copyInvite}
                size="icon"
                title="Copy"
                variant="outline"
              >
                <Copy className="size-4" />
              </Button>
              <Button
                disabled={rotating}
                onClick={rotateInvite}
                size="icon"
                title="Reset link"
                variant="outline"
              >
                <RefreshCw
                  className={cn("size-4", rotating && "animate-spin")}
                />
              </Button>
            </div>
          </div>
        )}

        {/* Members */}
        <div className="space-y-2">
          <Label>Members ({group.members.length})</Label>
          <div className="space-y-1">
            {group.members.map((member) => (
              <MemberRow
                isOwner={isOwner}
                key={member.userId}
                manage={manage}
                member={member}
                onChangeRole={changeRole}
                onRemove={removeMember}
                selfId={selfId}
              />
            ))}
          </div>
        </div>
      </div>
    </Overlay>
  );
}

/**
 * List of the user's groups. Opened from the user menu.
 */
export function GroupsOverlay({ overlayId }: { overlayId: string }) {
  const { push, closeAll } = useOverlay();
  const { refetch: refetchSession } = useSession();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setGroups(await api.group.getAll());
    } catch (error) {
      console.error("Failed to load groups:", error);
      toast.error("Failed to load groups");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Groups and logos are part of the session (shown in the user menu), so
  // refresh it after any change
  const handleChanged = useCallback(() => {
    load();
    refetchSession();
  }, [load, refetchSession]);

  const openGroup = (groupId: string) => {
    push(GroupDetailsOverlay, { groupId, onChanged: handleChanged });
  };

  return (
    <Overlay
      actions={[
        {
          label: "New Group",
          variant: "outline",
          onClick: () =>
            push(CreateGroupOverlay, {
              onCreated: (group: GroupSummary) => {
                handleChanged();
                openGroup(group.id);
              },
            }),
        },
        { label: "Done", onClick: closeAll },
      ]}
      overlayId={overlayId}
      title="Groups"
    >
      <p className="-mt-2 mb-4 text-muted-foreground text-sm">
        Share workflows and connections with the people in your groups
      </p>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Spinner />
        </div>
      )}

      {!loading && groups.length === 0 && (
        <div className="py-8 text-center text-muted-foreground text-sm">
          <Users className="mx-auto mb-2 size-8 opacity-50" />
          <p>You're not in any groups yet</p>
        </div>
      )}

      {!loading && groups.length > 0 && (
        <div className="space-y-1">
          {groups.map((group) => (
            <button
              className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted/50"
              key={group.id}
              onClick={() => openGroup(group.id)}
              type="button"
            >
              <GroupLogo group={group} />
              <span className="flex-1 truncate font-medium text-sm">
                {group.name}
              </span>
              <span className="text-muted-foreground text-xs">
                {group.memberCount}{" "}
                {group.memberCount === 1 ? "member" : "members"} ·{" "}
                <span className="capitalize">{group.role}</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
    </Overlay>
  );
}
