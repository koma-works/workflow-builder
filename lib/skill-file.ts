/** Reads and writes SKILL.md files, in the browser and on the server */

export const SKILL_FILE = "SKILL.md";
export const MAX_SKILL_NAME = 64;
export const MAX_SKILL_DESCRIPTION = 1024;

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FRONT_MATTER =
  /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const FIELD = /^([\w-]+):[ \t]*(.*)$/;
const BLOCK_VALUE = /^[>|][+-]?$/;
const ESCAPED = /\\(["\\])/g;
const LINE_BREAK = /\r?\n/;
const QUOTED = /^(["'])(.*)\1$/;

export type Skill = { name: string; description: string; instructions: string };

/** A value of the front matter. Lines after the first one are indented. */
function readField(lines: string[], name: string): string {
  const start = lines.findIndex((line) => FIELD.exec(line)?.[1] === name);
  if (start === -1) {
    return "";
  }
  const first = FIELD.exec(lines[start])?.[2].trim() ?? "";
  const next = lines.findIndex(
    (line, index) => index > start && FIELD.test(line)
  );
  const more = lines
    .slice(start + 1, next === -1 ? undefined : next)
    .map((line) => line.trim());
  const value = [BLOCK_VALUE.test(first) ? "" : first, ...more]
    .filter(Boolean)
    .join(" ");
  const quoted = QUOTED.exec(value);
  if (!quoted) {
    return value;
  }
  return quoted[1] === '"'
    ? quoted[2].replace(ESCAPED, "$1")
    : quoted[2].replaceAll("''", "'");
}

/** Throws an error that can be shown to the user when it isn't a skill */
export function parseSkill(text: string): Skill {
  const match = FRONT_MATTER.exec(text);
  const lines = match?.[1].split(LINE_BREAK) ?? [];
  const name = readField(lines, "name");
  const description = readField(lines, "description");
  if (!(name && description)) {
    throw new Error(
      `${SKILL_FILE} must start with a block between --- lines that has a name and a description`
    );
  }
  if (!SKILL_NAME.test(name) || name.length > MAX_SKILL_NAME) {
    throw new Error(
      `"${name}" can't be the name of a skill. Use up to ${MAX_SKILL_NAME} lowercase letters, numbers and single hyphens, such as release-notes.`
    );
  }
  if (description.length > MAX_SKILL_DESCRIPTION) {
    throw new Error(
      `The description of a skill can have up to ${MAX_SKILL_DESCRIPTION} characters`
    );
  }
  return {
    name,
    description,
    instructions: text.slice(match?.[0].length ?? 0).trim(),
  };
}

export function formatSkill({ name, description, instructions }: Skill) {
  // A JSON string is also a YAML one
  const value = JSON.stringify(description.replace(/\s+/g, " ").trim());
  return `---\nname: ${name}\ndescription: ${value}\n---\n\n${instructions.trim()}\n`;
}
