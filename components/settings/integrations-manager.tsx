"use client";

import { Pencil, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  DeleteConnectionOverlay,
  EditConnectionOverlay,
} from "@/components/overlays/edit-connection-overlay";
import { useOverlay } from "@/components/overlays/overlay-provider";
import { ShareGroupsOverlay } from "@/components/overlays/share-groups-overlay";
import { Button } from "@/components/ui/button";
import { IntegrationIcon } from "@/components/ui/integration-icon";
import { Spinner } from "@/components/ui/spinner";
import { api, type Integration } from "@/lib/api-client";
import { getIntegrationLabels } from "@/plugins";

// System integrations that don't have plugins
const SYSTEM_INTEGRATION_LABELS: Record<string, string> = {
  database: "Database",
};

type IntegrationsManagerProps = {
  onIntegrationChange?: () => void;
  filter?: string;
};

type IntegrationRowActionsProps = {
  integration: Integration;
  testing: boolean;
  onTest: (id: string) => void;
  onShare: (integration: Integration) => void;
  onEdit: (integration: Integration) => void;
  onDelete: (integration: Integration) => void;
};

function IntegrationRowActions({
  integration,
  testing,
  onTest,
  onShare,
  onEdit,
  onDelete,
}: IntegrationRowActionsProps) {
  return integration.isOwner === false ? (
    <span className="text-muted-foreground text-xs">
      {integration.groupId ? "Group connection" : "Shared with you"}
    </span>
  ) : (
    <div className="flex items-center gap-1">
      <Button
        className="h-7 px-2"
        disabled={testing}
        onClick={() => onTest(integration.id)}
        size="sm"
        variant="outline"
      >
        {testing ? (
          <Spinner className="size-3" />
        ) : (
          <span className="text-xs">Test</span>
        )}
      </Button>
      {/* Group connections already belong to a group */}
      {!integration.groupId && (
        <Button
          className="size-7"
          onClick={() => onShare(integration)}
          size="icon"
          title="Share with groups"
          variant="outline"
        >
          <Users className="size-3" />
        </Button>
      )}
      <Button
        className="size-7"
        onClick={() => onEdit(integration)}
        size="icon"
        variant="outline"
      >
        <Pencil className="size-3" />
      </Button>
      <Button
        className="size-7"
        onClick={() => onDelete(integration)}
        size="icon"
        variant="outline"
      >
        <Trash2 className="size-3" />
      </Button>
    </div>
  );
}

export function IntegrationsManager({
  onIntegrationChange,
  filter = "",
}: IntegrationsManagerProps) {
  const { push } = useOverlay();
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);

  const loadIntegrations = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.integration.getAll();
      setIntegrations(data);
    } catch (error) {
      console.error("Failed to load integrations:", error);
      toast.error("Failed to load integrations");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIntegrations();
  }, [loadIntegrations]);

  // Get integrations with their labels, sorted by label then name
  const integrationsWithLabels = useMemo(() => {
    const labels = getIntegrationLabels() as Record<string, string>;
    const filterLower = filter.toLowerCase();

    return integrations
      .map((integration) => ({
        ...integration,
        label:
          labels[integration.type] ||
          SYSTEM_INTEGRATION_LABELS[integration.type] ||
          integration.type,
      }))
      .filter((integration) => {
        if (!filter) return true;
        return (
          integration.label.toLowerCase().includes(filterLower) ||
          integration.name.toLowerCase().includes(filterLower) ||
          integration.type.toLowerCase().includes(filterLower)
        );
      })
      .sort((a, b) => {
        const labelCompare = a.label.localeCompare(b.label);
        if (labelCompare !== 0) {
          return labelCompare;
        }
        return a.name.localeCompare(b.name);
      });
  }, [integrations, filter]);

  const handleEdit = (integration: Integration) => {
    push(EditConnectionOverlay, {
      integration,
      onSuccess: () => {
        loadIntegrations();
        onIntegrationChange?.();
      },
      onDelete: () => {
        loadIntegrations();
        onIntegrationChange?.();
      },
    });
  };

  const handleDelete = (integration: Integration) => {
    push(DeleteConnectionOverlay, {
      integration,
      onSuccess: () => {
        loadIntegrations();
        onIntegrationChange?.();
      },
    });
  };

  const handleShare = (integration: Integration) => {
    push(ShareGroupsOverlay, {
      kind: "integration" as const,
      resourceId: integration.id,
      resourceName: integration.name || undefined,
    });
  };

  const handleTest = async (id: string) => {
    try {
      setTestingId(id);
      const result = await api.integration.testConnection(id);

      if (result.status === "success") {
        toast.success(result.message || "Connection successful");
      } else {
        toast.error(result.message || "Connection test failed");
      }
    } catch (error) {
      console.error("Connection test failed:", error);
      toast.error(
        error instanceof Error ? error.message : "Connection test failed"
      );
    } finally {
      setTestingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner />
      </div>
    );
  }

  const renderIntegrationsList = () => {
    if (integrations.length === 0) {
      return (
        <div className="py-8 text-center">
          <p className="text-muted-foreground text-sm">
            No connections configured yet
          </p>
        </div>
      );
    }

    if (integrationsWithLabels.length === 0) {
      return (
        <div className="py-8 text-center">
          <p className="text-muted-foreground text-sm">
            No connections match your filter
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-1">
        {integrationsWithLabels.map((integration) => (
          <div
            className="flex items-center justify-between rounded-md px-2 py-1.5"
            key={integration.id}
          >
            <div className="flex items-center gap-2">
              <IntegrationIcon
                className="size-4"
                integration={
                  integration.type === "ai-gateway"
                    ? "vercel"
                    : integration.type
                }
              />
              <span className="font-medium text-sm">{integration.label}</span>
              <span className="text-muted-foreground text-sm">
                {integration.name}
              </span>
              {integration.groupName && (
                <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground text-xs">
                  {integration.groupName}
                </span>
              )}
            </div>
            <IntegrationRowActions
              integration={integration}
              onDelete={handleDelete}
              onEdit={handleEdit}
              onShare={handleShare}
              onTest={handleTest}
              testing={testingId === integration.id}
            />
          </div>
        ))}
      </div>
    );
  };

  return <div className="space-y-1">{renderIntegrationsList()}</div>;
}
