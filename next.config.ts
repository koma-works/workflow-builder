import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  // Used from source, not built first
  transpilePackages: ["@komaworks/diagram-editor"],
};

export default withWorkflow(nextConfig);
