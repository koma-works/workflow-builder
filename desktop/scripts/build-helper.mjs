/**
 * Puts the 2 programs that Tauri adds to the app in src-tauri/binaries: the
 * helper as one file, and the Claude program that the Agent SDK comes with.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const binaries = join(root, "src-tauri/binaries");
const triple = execFileSync("rustc", ["--print", "host-tuple"], {
  encoding: "utf8",
}).trim();

// The Claude program is a dependency of the SDK, so look for it from there
const require = createRequire(import.meta.url);
const sdkRequire = createRequire(
  require.resolve("@anthropic-ai/claude-agent-sdk")
);
const claude = sdkRequire.resolve(
  `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`
);

mkdirSync(binaries, { recursive: true });
execFileSync(
  join(root, "node_modules/.bin/bun"),
  [
    "build",
    "--compile",
    "--minify",
    join(root, "helper/main.ts"),
    "--outfile",
    join(binaries, `agent-helper-${triple}`),
  ],
  { cwd: root, stdio: "inherit" }
);
const target = join(binaries, `claude-agent-${triple}`);
copyFileSync(claude, target);
chmodSync(target, 0o755);
