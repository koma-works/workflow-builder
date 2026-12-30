import type { AddedFileContent } from "@/lib/projects-shared";

/** What an AI app reads in one go, of all files together */
const MAX_TEXT = 60_000;

const decoder = new TextDecoder("utf-8", { fatal: true });

function readText(base64: string): string | null {
  try {
    const text = decoder.decode(Buffer.from(base64, "base64"));
    return text.includes("\0") ? null : text;
  } catch {
    // An image or another file that isn't text
    return null;
  }
}

/** The texts of a file or skill. SKILL.md comes first, so it is never cut off */
export function readFileContents(
  contents: AddedFileContent[],
  path: string | undefined,
  offset: number
) {
  const chosen = path
    ? contents.filter((file) => file.path === path)
    : contents.toSorted(
        (a, b) => Number(b.path === "SKILL.md") - Number(a.path === "SKILL.md")
      );
  let left = MAX_TEXT;
  return chosen.map((file) => {
    const text = readText(file.content);
    if (text === null) {
      return { path: file.path, isText: false };
    }
    const start = path ? offset : 0;
    const end = start + left;
    const shown = text.slice(start, end);
    left -= shown.length;
    return {
      path: file.path,
      text: shown,
      ...(end < text.length && { isCut: true, nextOffset: end }),
    };
  });
}
