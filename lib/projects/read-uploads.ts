import {
  type AddedFileContent,
  type AddedFileInput,
  MAX_ADDED_FILE_SIZE,
} from "@/lib/projects-shared";
import { parseSkill, SKILL_FILE } from "@/lib/skill-file";

/** Turns the files that a person chose in the browser into files and skills */

const ARCHIVE = /\.(zip|skill)$/i;
const SKILL_ARCHIVE = /\.skill$/i;
// What macOS and Windows add to a .zip
const SYSTEM_FILE = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$)/;
const DATA_URL_START = /^data:[^,]*,/;

export type Upload = AddedFileInput & { name: string };

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(String(reader.result).replace(DATA_URL_START, ""));
    reader.onerror = () => reject(new Error("The file could not be read"));
    reader.readAsDataURL(blob);
  });
}

export function toText(content: string): string {
  const bytes = Uint8Array.from(atob(content), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function toSkillUpload(contents: AddedFileContent[]): Upload {
  const main = contents.find(({ path }) => path === SKILL_FILE);
  const { name } = parseSkill(toText(main?.content ?? ""));
  return { kind: "skill", name, contents };
}

export async function toSkillContent(text: string): Promise<AddedFileContent> {
  return { path: SKILL_FILE, content: await toBase64(new Blob([text])) };
}

/** The skills in an archive: each folder that has a SKILL.md */
async function readSkillArchive(file: File): Promise<Upload[]> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(file).catch(() => {
    throw new Error("The archive could not be opened");
  });
  const entries = Object.values(zip.files).filter(
    ({ dir, name }) => !(dir || SYSTEM_FILE.test(name))
  );
  const folders = entries
    .filter(
      ({ name }) => name === SKILL_FILE || name.endsWith(`/${SKILL_FILE}`)
    )
    .map(({ name }) => name.slice(0, -SKILL_FILE.length))
    .sort((a, b) => a.length - b.length);
  // A SKILL.md further down in a skill belongs to that skill
  const roots = folders.filter(
    (folder, index) =>
      !folders.slice(0, index).some((other) => folder.startsWith(other))
  );
  return Promise.all(
    roots.map(async (root) => {
      const contents: AddedFileContent[] = [];
      let size = 0;
      for (const entry of entries) {
        if (entry.name.startsWith(root)) {
          const blob = await entry.async("blob");
          size += blob.size;
          // Before the rest is unpacked, which could be far larger
          if (size > MAX_ADDED_FILE_SIZE) {
            throw new Error("A skill can have up to 3 MB");
          }
          contents.push({
            path: entry.name.slice(root.length),
            content: await toBase64(blob),
          });
        }
      }
      return toSkillUpload(contents);
    })
  );
}

/** Throws an error that can be shown to the user */
export async function readUpload(file: File): Promise<Upload[]> {
  if (file.size === 0) {
    throw new Error("The file is empty");
  }
  if (file.size > MAX_ADDED_FILE_SIZE) {
    throw new Error("A file can have up to 3 MB");
  }
  if (file.name.toLowerCase() === SKILL_FILE.toLowerCase()) {
    return [
      toSkillUpload([{ path: SKILL_FILE, content: await toBase64(file) }]),
    ];
  }
  if (ARCHIVE.test(file.name)) {
    const skills = await readSkillArchive(file);
    if (skills.length > 0) {
      return skills;
    }
    if (SKILL_ARCHIVE.test(file.name)) {
      throw new Error(`There is no ${SKILL_FILE} in it`);
    }
  }
  return [
    {
      kind: "file",
      name: file.name,
      contents: [{ path: file.name, content: await toBase64(file) }],
    },
  ];
}
