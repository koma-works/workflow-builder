"use client";

import { AgentLauncher } from "@/components/agent/agent-launcher";
import { OverlayContainer } from "@/components/overlays/overlay-container";
import { OverlaySync } from "@/components/overlays/overlay-sync";

/**
 * Global modals and overlays that need to be rendered once at app level
 */
export function GlobalModals() {
  return (
    <>
      <OverlayContainer />
      <OverlaySync />
      <AgentLauncher />
    </>
  );
}
