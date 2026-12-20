type ConfluenceUser = {
  accountId?: string;
  type?: string;
};

export async function testConfluence(credentials: Record<string, string>) {
  try {
    const site = credentials.CONFLUENCE_SITE_URL;
    const email = credentials.CONFLUENCE_EMAIL;
    const token = credentials.CONFLUENCE_API_TOKEN;

    if (!(site && email && token)) {
      return {
        success: false,
        error:
          "CONFLUENCE_SITE_URL, CONFLUENCE_EMAIL and CONFLUENCE_API_TOKEN are required",
      };
    }

    // Accept "my-team", "my-team.atlassian.net" or a full URL
    const trimmed = site
      .trim()
      .replace(/\/+$/, "")
      .replace(/\/wiki$/, "");
    let baseUrl = trimmed;
    if (!trimmed.startsWith("http")) {
      baseUrl = trimmed.includes(".")
        ? `https://${trimmed}`
        : `https://${trimmed}.atlassian.net`;
    }

    const response = await fetch(`${baseUrl}/wiki/rest/api/user/current`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${btoa(`${email}:${token}`)}`,
      },
    });

    if (!response.ok) {
      if (response.status === 401) {
        return {
          success: false,
          error:
            "Invalid credentials. Check your Atlassian email and API token.",
        };
      }
      if (response.status === 404) {
        return {
          success: false,
          error: `No Confluence site found at ${baseUrl}`,
        };
      }
      return {
        success: false,
        error: `API validation failed: HTTP ${response.status}`,
      };
    }

    const user = (await response.json()) as ConfluenceUser;
    // Bad credentials can come back as the anonymous user instead of a 401
    if (!user.accountId || user.type === "anonymous") {
      return {
        success: false,
        error: "Invalid credentials. Check your Atlassian email and API token.",
      };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
