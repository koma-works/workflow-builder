import "server-only";

import { gzipSync } from "node:zlib";
import { listFilesForRun } from "@/lib/db/repository-files";
import { getKnowledgePath } from "./knowledge";

/**
 * The files and skills that people added to a repository, for the sandbox of
 * an agent. They are kept outside the repository, so they are never committed.
 */

const FOLDER = "tmp/knowledge";
const KNOWLEDGE_PATH = /^\/(github\.com|bitbucket\.org)\/(.+)\.md$/;
const BLOCK = 512;

/** Lets Claude Code find the skills. A no-op when there are none. */
export const INSTALL_SKILLS = `if [ -d /${FOLDER}/skills ]; then mkdir -p "$HOME/.claude" && cp -r /${FOLDER}/skills "$HOME/.claude/"; fi`;

export type AddedFiles = {
  /** Tells the agent what there is, or empty */
  prompt: string;
  /** Folder that the agent may read besides the repository, or empty */
  folder: string;
  /** A .tar.gz to extract at the root of the sandbox, in Base64, or empty */
  archive: string;
};

type Entry = { folder: string; name: string; content: Buffer };

/** One file in the ustar format: a header, then the content in full blocks */
function toTarEntry({ folder, name, content }: Entry): Buffer {
  const header = Buffer.alloc(BLOCK);
  const octal = (value: number, length: number) =>
    value.toString(8).padStart(length - 1, "0");
  header.write(name, 0, 100);
  // Skills can have scripts
  header.write(octal(0o755, 8), 100);
  header.write(octal(0, 8), 108);
  header.write(octal(0, 8), 116);
  header.write(octal(content.length, 12), 124);
  header.write(octal(Math.floor(Date.now() / 1000), 12), 136);
  // The checksum is counted with spaces in its own place
  header.write(" ".repeat(8), 148);
  header.write("0", 156);
  header.write("ustar\0", 257);
  header.write("00", 263);
  header.write(folder, 345, 155);
  const checksum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${octal(checksum, 7)}\0 `, 148);
  const padding = Buffer.alloc((BLOCK - (content.length % BLOCK)) % BLOCK);
  return Buffer.concat([header, content, padding]);
}

function toArchive(entries: Entry[]): string {
  // Two empty blocks end the archive
  const end = Buffer.alloc(2 * BLOCK);
  return gzipSync(Buffer.concat([...entries.map(toTarEntry), end])).toString(
    "base64"
  );
}

function toList(names: string[]): string {
  return names.map((name) => `"${name}"`).join(", ");
}

/**
 * Loads what the workflow's group added to the repository. Without skills for
 * an agent that only reads, because it can't follow most of them.
 */
export async function getAddedFiles(
  executionId: string | undefined,
  repositoryUrl: string,
  options: { withSkills: boolean }
): Promise<AddedFiles> {
  const [, host, fullName] =
    getKnowledgePath(repositoryUrl ?? "")?.match(KNOWLEDGE_PATH) ?? [];
  const added =
    executionId && fullName
      ? await listFilesForRun(executionId, {
          provider: host === "github.com" ? "github" : "bitbucket",
          fullName,
        })
      : [];
  const files = added.filter(({ kind }) => kind === "file");
  const skills = options.withSkills
    ? added.filter(({ kind }) => kind === "skill")
    : [];
  if (files.length + skills.length === 0) {
    return { prompt: "", folder: "", archive: "" };
  }

  const folder = `/${FOLDER}/files`;
  const prompt = [
    files.length > 0 &&
      `The team added files for work on this repository, in ${folder}: ${toList(files.map(({ name }) => name))}. Read those that concern this task before you start. They are not part of the repository, so do not copy them into it unless the task asks for that.`,
    skills.length > 0 &&
      `The team also added skills for work on this repository: ${toList(skills.map(({ name }) => name))}. Use each one where it fits.`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const archive = toArchive(
    [...files, ...skills].flatMap(({ kind, name, contents }) =>
      contents.map(({ path, content }: { path: string; content: string }) => ({
        folder:
          kind === "file"
            ? `${FOLDER}/files`
            : `${FOLDER}/skills/${name}`,
        name: path,
        content: Buffer.from(content, "base64"),
      }))
    )
  );
  return { prompt, folder: files.length > 0 ? folder : "", archive };
}
