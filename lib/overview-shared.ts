// Shared (client and server) types for the overview page

export type OverviewRun = {
  status:
    | "pending"
    | "running"
    | "waiting"
    | "success"
    | "error"
    | "cancelled";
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
  /** False when the user can only look at it and its runs */
  canEdit: boolean;
  activeRunCount: number;
  /** The run that tells the workflow's status: a waiting, active or finished one */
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
