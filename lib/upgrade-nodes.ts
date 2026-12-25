import { LEGACY_CONFIG_KEYS } from "@/plugins/legacy-mappings";
import type { WorkflowNode } from "./workflow-store";

function upgradeConfig(
  config: Record<string, unknown>
): Record<string, unknown> {
  const renames = LEGACY_CONFIG_KEYS[config.actionType as string];
  if (!renames) {
    return config;
  }
  const upgraded = { ...config };
  for (const [key, legacyKeys] of Object.entries(renames)) {
    const value = legacyKeys
      .map((legacyKey) => config[legacyKey])
      .filter(Boolean)
      .join("/");
    if (value && !upgraded[key]) {
      upgraded[key] = value;
    }
    for (const legacyKey of legacyKeys) {
      delete upgraded[legacyKey];
    }
  }
  return upgraded;
}

/**
 * Gives the settings of saved steps their current names. Use it wherever nodes
 * are read from the database, so workflows saved earlier keep working.
 */
export function upgradeNodes(nodes: WorkflowNode[]): WorkflowNode[] {
  return nodes.map((node) =>
    node.data?.config
      ? {
          ...node,
          data: { ...node.data, config: upgradeConfig(node.data.config) },
        }
      : node
  );
}
