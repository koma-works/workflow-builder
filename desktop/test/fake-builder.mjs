/**
 * A stand-in for the workflow builder, so the tickets can be tried without an
 * account: its sign-in for apps, and the ticket tools of its MCP server.
 *
 * Run it alone with `node test/fake-builder.mjs 4242`, and start a debug build
 * of the app with BUILDER_URL=http://127.0.0.1:4242.
 */
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const DAY = 24 * 60 * 60 * 1000;
const PROJECT = "SHOP";
const SITE = "example.atlassian.net";

function makeTicket(number, summary, status, statusCategory, other = {}) {
  const key = `${PROJECT}-${number}`;
  return {
    key,
    summary,
    description: "",
    status,
    statusCategory,
    issueType: "Task",
    priority: "Medium",
    assignee: "Test Person",
    updated: new Date(Date.now() - number * DAY).toISOString(),
    url: `https://${SITE}/browse/${key}`,
    ...other,
  };
}

const TICKETS = [
  makeTicket(12, "Cart loses items after sign-in", "In Review", "In Progress", {
    issueType: "Bug",
    priority: "High",
    description:
      "Steps to reproduce:\nAdd two items to the cart\nSign in\n\nActual result: the cart is empty.\nExpected: both items are still there.",
  }),
  makeTicket(3, "Show delivery time on the product page", "To Do", "To Do"),
  makeTicket(40, "Send a receipt by email", "Done", "Done"),
  makeTicket(21, "Update the payment library", "Blocked", "In Progress", {
    assignee: null,
  }),
];
const COMMENTS = [
  {
    author: "Mari",
    body: "It also happens with one item.",
    createdAt: new Date(Date.now() - DAY).toISOString(),
  },
];

const TOOLS = {
  list_my_tickets: () => ({
    tickets: TICKETS.filter(
      ({ assignee, statusCategory }) => assignee && statusCategory !== "Done"
    ).map(({ description, assignee, ...ticket }) => ({
      ...ticket,
      estimateMinutes: 240,
      remainingMinutes: 90,
      loggedMinutes: 150,
    })),
    hasMore: false,
  }),
  list_projects: () => [
    { projectKey: "DEMO", site: "custom", repositories: [] },
    { projectKey: PROJECT, site: SITE, repositories: [] },
  ],
  search_project_tickets: ({ search = "", includeDone = false }) => ({
    tickets: TICKETS.filter(
      ({ key, summary, statusCategory }) =>
        (includeDone || statusCategory !== "Done") &&
        `${key} ${summary}`.toLowerCase().includes(search.toLowerCase())
    ),
    hasMore: false,
  }),
  get_ticket: ({ key }) => {
    const ticket = TICKETS.find((found) => found.key === key);
    if (!ticket) {
      throw new Error("Ticket not found");
    }
    return {
      ticket: {
        ...ticket,
        reporter: "Mari",
        labels: ["web"],
        comments: COMMENTS,
      },
      repositories: [],
    };
  },
};

/** With hasMyTickets false, it is a builder from before that tool */
export async function startFakeBuilder({ port = 0, hasMyTickets = true } = {}) {
  const codes = new Map();
  const accessTokens = new Set();
  const refreshTokens = new Set();
  let url = "";

  const makeTokens = () => {
    const access = randomUUID();
    const refresh = randomUUID();
    accessTokens.add(access);
    refreshTokens.add(refresh);
    return {
      access_token: access,
      refresh_token: refresh,
      expires_in: 3600,
      token_type: "Bearer",
    };
  };

  const readTokenRequest = (form) => {
    if (form.get("grant_type") === "refresh_token") {
      // Each one works once
      return refreshTokens.delete(form.get("refresh_token"));
    }
    const asked = codes.get(form.get("code"));
    codes.delete(form.get("code"));
    const challenge = createHash("sha256")
      .update(form.get("code_verifier") ?? "")
      .digest("base64url");
    return (
      asked?.get("code_challenge") === challenge &&
      asked.get("redirect_uri") === form.get("redirect_uri") &&
      asked.get("client_id") === form.get("client_id") &&
      form.get("resource") === `${url}/api/mcp`
    );
  };

  const callTool = ({ id, params }) => {
    const tool =
      params.name === "list_my_tickets" && !hasMyTickets
        ? undefined
        : TOOLS[params.name];
    if (!tool) {
      const message = `Tool ${params.name} not found`;
      return { jsonrpc: "2.0", id, error: { code: -32_602, message } };
    }
    const answer = (text, isError) => ({
      jsonrpc: "2.0",
      id,
      result: { content: [{ type: "text", text }], isError },
    });
    try {
      return answer(JSON.stringify(tool(params.arguments)));
    } catch (error) {
      return answer(error.message, true);
    }
  };

  const authorize = (query) => {
    const code = randomUUID();
    codes.set(code, query);
    const back = new URL(query.get("redirect_uri"));
    back.searchParams.set("state", query.get("state"));
    back.searchParams.set("iss", `${url}/api/auth`);
    if (query.has("deny")) {
      back.searchParams.set("error", "access_denied");
    } else {
      back.searchParams.set("code", code);
    }
    return back.href;
  };

  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) {
      body += part;
    }
    const { pathname, searchParams } = new URL(request.url, url);
    const send = (status, data) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(data));
    };
    switch (pathname) {
      case "/.well-known/oauth-protected-resource/api/mcp":
        return send(200, {
          resource: `${url}/api/mcp`,
          authorization_servers: [`${url}/api/auth`],
        });
      case "/.well-known/oauth-authorization-server/api/auth":
        return send(200, {
          issuer: `${url}/api/auth`,
          authorization_endpoint: `${url}/authorize`,
          token_endpoint: `${url}/token`,
          registration_endpoint: `${url}/register`,
          revocation_endpoint: `${url}/revoke`,
        });
      case "/register":
        return send(201, { client_id: randomUUID() });
      case "/authorize":
        response.writeHead(302, { location: authorize(searchParams) });
        return response.end();
      case "/token":
        return readTokenRequest(new URLSearchParams(body))
          ? send(200, makeTokens())
          : send(400, { error: "invalid_grant" });
      case "/revoke":
        refreshTokens.delete(new URLSearchParams(body).get("token"));
        return send(200, {});
      case "/test/expire":
        accessTokens.clear();
        return send(200, {});
      case "/api/mcp": {
        const token = request.headers.authorization?.replace("Bearer ", "");
        if (!accessTokens.has(token)) {
          return send(401, { error: "invalid_token" });
        }
        // The real one answers with a stream too
        response.writeHead(200, { "content-type": "text/event-stream" });
        return response.end(
          `event: message\ndata: ${JSON.stringify(callTool(JSON.parse(body)))}\n\n`
        );
      }
      default:
        return send(404, {});
    }
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}`;
  return { url, close: () => server.close() };
}

if (process.argv[1] === import.meta.filename) {
  const { url } = await startFakeBuilder({
    port: Number(process.argv[2] ?? 0),
    hasMyTickets: !process.argv.includes("--without-my-tickets"),
  });
  console.log(`Fake workflow builder on ${url}`);
}
