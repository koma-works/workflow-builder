/** Shared (client and server) types of the apps that use the MCP server */
export type ConnectedApp = {
  id: string;
  /** The app chose it, so it proves nothing */
  name: string;
  /** Whether it may start workflows, not only read */
  canRun: boolean;
  connectedAt: string | null;
};

export type ConnectedApps = {
  /** Address to give to an app. Null when this server has no HTTPS */
  url: string | null;
  apps: ConnectedApp[];
};
