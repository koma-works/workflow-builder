import { ProjectError } from "@/lib/projects/project-error";
import {
  type AddedFileContent,
  type AddedFileKind,
  MAX_ADDED_FILE_SIZE,
} from "@/lib/projects-shared";
import { parseSkill, SKILL_FILE } from "@/lib/skill-file";
import { getErrorMessage } from "@/lib/utils";

const MAX_SKILL_FILES = 100;
// What the archive for the sandbox can hold
const MAX_PATH_BYTES = 100;
// Control characters, and those that separate folders
const NOT_IN_NAMES = /[\p{Cc}\\/]/u;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

export type NewAddedFile = {
  kind: AddedFileKind;
  name: string;
  description: string;
  size: number;
  contents: AddedFileContent[];
};

function refuse(message: string): never {
  throw new ProjectError(message, 400);
}

/** The path ends up in the agent's sandbox, so it must stay in its folder */
function isSafePath(path: string): boolean {
  return (
    Buffer.byteLength(path) <= MAX_PATH_BYTES &&
    path
      .split("/")
      .every(
        (part) =>
          part.trim() !== "" &&
          part !== "." &&
          part !== ".." &&
          !NOT_IN_NAMES.test(part)
      )
  );
}

function readContents(value: unknown): AddedFileContent[] {
  if (!Array.isArray(value) || value.length === 0) {
    return refuse("Choose a file");
  }
  return value.map((entry) => {
    const { path, content } = (entry ?? {}) as Record<string, unknown>;
    if (typeof path !== "string" || !isSafePath(path)) {
      return refuse(
        `"${path}" can't be used as a file name. It can have up to ${MAX_PATH_BYTES} characters, without special ones.`
      );
    }
    if (
      typeof content !== "string" ||
      content.length % 4 !== 0 ||
      !BASE64.test(content)
    ) {
      return refuse(`The content of ${path} is not valid`);
    }
    return { path, content };
  });
}

function readSkill(contents: AddedFileContent[]) {
  if (contents.length > MAX_SKILL_FILES) {
    return refuse(`A skill can have up to ${MAX_SKILL_FILES} files`);
  }
  if (new Set(contents.map(({ path }) => path)).size !== contents.length) {
    return refuse("The skill has two files with the same name");
  }
  const main = contents.find(({ path }) => path === SKILL_FILE);
  if (!main) {
    return refuse(`A skill needs a ${SKILL_FILE} file`);
  }
  try {
    return parseSkill(Buffer.from(main.content, "base64").toString("utf8"));
  } catch (error) {
    return refuse(getErrorMessage(error));
  }
}

/** The file or skill in a request: { kind, contents } */
export async function readAddedFile(request: Request): Promise<NewAddedFile> {
  const body = await request.json().catch(() => null);
  const contents = readContents(body?.contents);
  const size = contents.reduce(
    (total, { content }) => total + Buffer.byteLength(content, "base64"),
    0
  );
  if (size > MAX_ADDED_FILE_SIZE) {
    return refuse(
      `This is too large. The limit is ${MAX_ADDED_FILE_SIZE / 1024 / 1024} MB.`
    );
  }
  if (body.kind === "skill") {
    const { name, description } = readSkill(contents);
    return { kind: "skill", name, description, size, contents };
  }
  const [{ path }] = contents;
  if (body.kind !== "file" || contents.length !== 1 || path.includes("/")) {
    return refuse("Add one file at a time");
  }
  return { kind: "file", name: path, description: "", size, contents };
}
