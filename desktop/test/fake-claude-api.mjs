/**
 * A stand-in for the Claude API, so the app can be tried without a key. It
 * looks at the person's last message and answers with the tool call written
 * there: `tool <name> <input as JSON>`. Any other message gets a short text.
 *
 * Run it alone with `node test/fake-claude-api.mjs 4141`.
 */
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const TOOL_CALL = /tool (\w+) (\{.*\})/s;

function readText(content) {
  return typeof content === "string"
    ? content
    : content.map((block) => block.text ?? "").join("\n");
}

function getAnswer({ messages }) {
  const last = messages.findLast(({ role }) => role === "user");
  const results = Array.isArray(last.content)
    ? last.content.filter(({ type }) => type === "tool_result")
    : [];
  // After a stop, the next message comes together with the result
  const isNewMessage =
    Array.isArray(last.content) &&
    last.content.at(-1).type === "text" &&
    !last.content.at(-1).text.startsWith("<");
  if (results.length > 0 && !isNewMessage) {
    return { text: results[0].is_error ? "That did not work." : "Done." };
  }
  const call = readText(last.content).match(TOOL_CALL);
  return call
    ? { text: "I will do that.", tool: call[1], input: call[2] }
    : { text: "Hello from the fake Claude." };
}

function writeAnswer(response, model, answer) {
  const send = (type, data) =>
    response.write(
      `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`
    );
  response.writeHead(200, { "content-type": "text/event-stream" });
  send("message_start", {
    message: {
      id: `msg_${Date.now()}`,
      type: "message",
      role: "assistant",
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 1 },
    },
  });
  const blocks = [
    [
      { type: "text", text: "" },
      { type: "text_delta", text: answer.text },
    ],
  ];
  if (answer.tool) {
    blocks.push([
      {
        type: "tool_use",
        id: `toolu_${Date.now()}`,
        name: answer.tool,
        input: {},
      },
      { type: "input_json_delta", partial_json: answer.input },
    ]);
  }
  for (const [index, [content_block, delta]] of blocks.entries()) {
    send("content_block_start", { index, content_block });
    send("content_block_delta", { index, delta });
    send("content_block_stop", { index });
  }
  send("message_delta", {
    delta: {
      stop_reason: answer.tool ? "tool_use" : "end_turn",
      stop_sequence: null,
    },
    usage: { output_tokens: 20 },
  });
  send("message_stop", {});
  response.end();
}

/** Resolves to the server's address and the requests it got */
export async function startFakeApi(port = 0) {
  const requests = [];
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) {
      text += chunk;
    }
    const { pathname } = new URL(request.url, "http://localhost");
    if (pathname !== "/v1/messages") {
      response.writeHead(404, { "content-type": "application/json" });
      response.end("{}");
      return;
    }
    const body = JSON.parse(text);
    requests.push({ headers: request.headers, body });
    if (request.headers["x-api-key"] === "wrong") {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          type: "error",
          error: { type: "authentication_error", message: "invalid x-api-key" },
        })
      );
      return;
    }
    writeAnswer(response, body.model, getAnswer(body));
  });
  await new Promise((resolve) => {
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => server.close(),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startFakeApi(Number(process.argv[2] ?? 4141));
  console.log(`Fake Claude API on ${url}`);
}
