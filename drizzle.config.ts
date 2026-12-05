import { config } from "dotenv";
import type { Config } from "drizzle-kit";

config();

export default {
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  trustedOrigins: [process.env.VERCEL_URL,"workflow-builder-konsa.vercel.app" ],
  dbCredentials: {
    url: process.env.DATABASE_URL || "postgres://localhost:5432/workflow",
  },
} satisfies Config;
