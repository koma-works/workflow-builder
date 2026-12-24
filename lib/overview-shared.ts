// Shared (client and server) types for the overview page

export type OverviewRun = {
  status: "pending" | "running" | "success" | "error" | "cancelled";
  startedAt: string;
  completedAt: string | null;
  /** Set when the run was for this step only */
  stepName: string | null;
};

export type OverviewWorkflow = {
  id: string;
  name: string;
  description: string | null;
  updatedAt: string;
  /** False when only its creator can see it */
  isShared: boolean;
  isOwner: boolean;
  activeRunCount: number;
  /** The newest active run, otherwise the newest finished one */
  run: OverviewRun | null;

};

export type OverviewGroup = {
  id: string;
  name: string;
  logoUrl: string | null;
  memberCount: number;
  workflowCount: number;
  activeRunCount: number;
};

export type Overview = {
  activeGroupId: string | null;
  workflows: OverviewWorkflow[];
  groups: OverviewGroup[];
};
