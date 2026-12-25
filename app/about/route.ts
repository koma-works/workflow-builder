import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Read once at build time, so docs/one-pager.html stays the only copy
export const dynamic = "force-static";

export async function GET() {
  const html = await readFile(
    join(process.cwd(), "docs", "one-pager.html"),
    "utf8"
  );

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
