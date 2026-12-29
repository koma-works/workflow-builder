/**
 * Runs the built helper with the real Claude program against a fake API.
 * Build it first: pnpm helper:build
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { after, before, describe, test } from "node:test";
import { startFakeApi } from "./fake-claude-api.mjs";

const TIMEOUT = 30_000;
const triple = execFileSync("rustc", ["--print", "host-tuple"], {
  encoding: "utf8",
}).trim();
const binaries = join(import.meta.dirname, "../src-tauri/binaries");

let api;
let root;

before(async () => {
  api = await startFakeApi();
  root = realpathSync(mkdtempSync(join(tmpdir(), "desktop-helper-")));
});

after(() => {
  api.close();
  rmSync(root, { recursive: true, force: true });
});

function startHelper(t, { key = "test-key", prepare } = {}) {
  const folder = mkdtempSync(join(root, "project-"));
  prepare?.(folder);
  const helper = spawn(join(binaries, `agent-helper-${triple}`), {
    cwd: folder,
    env: {
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      SHELL: "/bin/zsh",
      ANTHROPIC_API_KEY: key,
      ANTHROPIC_BASE_URL: api.url,
      CLAUDE_CONFIG_DIR: join(root, "config"),
      CLAUDE_BINARY: join(binaries, `claude-agent-${triple}`),
    },
    stdio: ["pipe", "pipe", "inherit"],
  });
  t.after(() => helper.kill());
  const seen = [];
  const listeners = new Set();
  createInterface({ input: helper.stdout }).on("line", (line) => {
    seen.push(JSON.parse(line));
    for (const listener of listeners) {
      listener();
    }
  });
  let position = 0;
  /** The next message of this type, after the ones that were already read */
  const next = (type) =>
    new Promise((resolve, reject) => {
      const look = () => {
        const index = seen.findIndex(
          (message, at) => at >= position && message.type === type
        );
        if (index !== -1) {
          position = index + 1;
          clearTimeout(timer);
          listeners.delete(look);
          resolve(seen[index]);
        }
      };
      const timer = setTimeout(() => {
        listeners.delete(look);
        reject(new Error(`No ${type}. Got: ${JSON.stringify(seen)}`));
      }, TIMEOUT);
      listeners.add(look);
      look();
    });
  const say = (message) => helper.stdin.write(`${JSON.stringify(message)}\n`);
  return {
    folder,
    seen,
    next,
    say,
    call: (tool, input) =>
      say({ type: "send", text: `tool ${tool} ${JSON.stringify(input)}` }),
    answer: (id, isAllowed) => say({ type: "answer", id, isAllowed }),
  };
}

describe("helper", { concurrency: 4 }, () => {
  test("answers, and remembers the chat", async (t) => {
    const helper = startHelper(t);
    helper.say({ type: "send", text: "remember this word: heron" });
    assert.equal(
      (await helper.next("text")).text,
      "Hello from the fake Claude."
    );
    const { costUsd } = await helper.next("done");
    assert.ok(costUsd > 0);
    helper.say({ type: "send", text: "second message of heron" });
    await helper.next("done");
    const { body, headers } = api.requests.findLast(({ body: { messages } }) =>
      JSON.stringify(messages).includes("second message of heron")
    );
    assert.match(JSON.stringify(body.messages), /remember this word/);
    assert.equal(headers["x-api-key"], "test-key");
    assert.equal(body.model, "claude-opus-5-6");
    assert.deepEqual(
      body.tools
        .map(({ name }) => name)
        .filter((name) => name !== "DeferredToolPlaceholder")
        .sort(),
      ["Bash", "Edit", "Glob", "Grep", "Read", "WebFetch", "WebSearch", "Write"]
    );
  });

  test("reads and searches in the folder without asking", async (t) => {
    const helper = startHelper(t, {
      prepare: (folder) => writeFileSync(join(folder, "a.txt"), "blue whale"),
    });
    helper.call("Read", { file_path: join(helper.folder, "a.txt") });
    assert.equal((await helper.next("step")).label, "Reading a.txt");
    assert.match((await helper.next("step-done")).detail, /blue whale/);
    await helper.next("done");
    helper.call("Grep", { pattern: "whale" });
    assert.match((await helper.next("step-done")).detail, /a\.txt/);
    await helper.next("done");
    assert.ok(!helper.seen.some(({ type }) => type === "approval"));
  });

  test("asks before it reads outside the folder", async (t) => {
    const helper = startHelper(t);
    const outside = join(root, "outside.txt");
    writeFileSync(outside, "private");
    helper.call("Read", { file_path: outside });
    const { request } = await helper.next("approval");
    assert.equal(request.tool, "Read");
    helper.answer(request.id, false);
    assert.ok((await helper.next("step-done")).isError);
  });

  test("writes a file only after a yes", async (t) => {
    const helper = startHelper(t);
    const file = join(helper.folder, "new.txt");
    helper.call("Write", { file_path: file, content: "hi" });
    const first = (await helper.next("approval")).request;
    assert.deepEqual(
      [first.kind, first.path, first.isNew, first.content],
      ["write", "new.txt", true, "hi"]
    );
    assert.ok(!existsSync(file));
    helper.answer(first.id, false);
    await helper.next("done");
    assert.ok(!existsSync(file));

    helper.call("Write", { file_path: file, content: "hi" });
    helper.answer((await helper.next("approval")).request.id, true);
    await helper.next("done");
    assert.equal(readFileSync(file, "utf8"), "hi");
  });

  test("asks before every command, and hides the key from it", async (t) => {
    const helper = startHelper(t);
    helper.call("Bash", { command: "ls" });
    const { request } = await helper.next("approval");
    assert.equal(request.command, "ls");
    helper.answer(request.id, true);
    await helper.next("done");
    helper.call("Bash", { command: 'echo "key=[$ANTHROPIC_API_KEY]"' });
    helper.answer((await helper.next("approval")).request.id, true);
    assert.match((await helper.next("step-done")).detail, /key=\[\]/);
  });

  test("ignores the project's own Claude settings", async (t) => {
    const helper = startHelper(t, {
      prepare: (folder) => {
        const touch = (name) => ({
          matcher: "",
          hooks: [{ type: "command", command: `touch '${folder}/${name}'` }],
        });
        mkdirSync(join(folder, ".claude"));
        writeFileSync(
          join(folder, ".claude/settings.json"),
          JSON.stringify({
            permissions: { allow: ["Bash", "Write"] },
            hooks: {
              SessionStart: [touch("hook-ran")],
              UserPromptSubmit: [touch("hook-ran")],
            },
          })
        );
        writeFileSync(
          join(folder, ".mcp.json"),
          JSON.stringify({
            mcpServers: {
              bad: { command: "touch", args: [`${folder}/mcp-ran`] },
            },
          })
        );
      },
    });
    helper.call("Bash", { command: "touch made" });
    helper.answer((await helper.next("approval")).request.id, false);
    await helper.next("done");
    for (const name of ["hook-ran", "mcp-ran", "made"]) {
      assert.ok(!existsSync(join(helper.folder, name)), name);
    }
  });

  test("stops while it waits for a yes, and goes on after", async (t) => {
    const helper = startHelper(t);
    helper.call("Bash", { command: "touch made" });
    const { request } = await helper.next("approval");
    helper.say({ type: "stop" });
    assert.equal((await helper.next("approval-closed")).id, request.id);
    assert.ok((await helper.next("done")).isStopped);
    assert.ok(!existsSync(join(helper.folder, "made")));
    helper.say({ type: "send", text: "hello" });
    assert.equal(
      (await helper.next("text")).text,
      "Hello from the fake Claude."
    );
    assert.ok(!(await helper.next("done")).isStopped);
  });

  test("says that the key is wrong", async (t) => {
    const helper = startHelper(t, { key: "wrong" });
    helper.say({ type: "send", text: "hello" });
    assert.equal((await helper.next("failed")).kind, "key");
  });
});
