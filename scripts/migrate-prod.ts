import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const VERCEL_ENV = process.env.VERCEL_ENV;

// Runs the migrator directly instead of `drizzle-kit migrate`, which exits
// with code 1 without printing the database error.
async function runMigrations(databaseUrl: string) {
  const client = postgres(databaseUrl, {
    max: 1,
    // Hide "already exists, skipping" notices about drizzle's own table
    onnotice: () => undefined,
  });

  try {
    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  } finally {
    await client.end();
  }
}

function logMigrationError(error: unknown) {
  // drizzle wraps the database error and keeps the original in `cause`
  const cause = error instanceof Error && error.cause ? error.cause : error;

  if (cause instanceof postgres.PostgresError) {
    console.error(`Migration failed: ${cause.message} (code ${cause.code})`);
    if (cause.detail) {
      console.error(`Detail: ${cause.detail}`);
    }
    if (error instanceof Error && error !== cause) {
      console.error(error.message);
    }
    return;
  }

  console.error("Migration failed:", cause);
}

async function main() {
  if (VERCEL_ENV !== "production") {
    console.log(`Skipping migrations (VERCEL_ENV=${VERCEL_ENV ?? "not set"})`);
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
  }

  console.log("Running database migrations for production...");
  await runMigrations(databaseUrl);
  console.log("Migrations completed successfully");
}

main().catch((error) => {
  logMigrationError(error);
  process.exit(1);
});
