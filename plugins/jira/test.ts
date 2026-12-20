type JiraUser = {
  accountId?: string;
  displayName?: string;
};

export async function testJira(credentials: Record<string, string>) {
  try {
    const site = credentials.JIRA_SITE_URL;
    const email = credentials.JIRA_EMAIL;
    const token = credentials.JIRA_API_TOKEN;

    if (!(site && email && token)) {
      return {
        success: false,
        error: "JIRA_SITE_URL, JIRA_EMAIL and JIRA_API_TOKEN are required",
      };
    }

    // Accept "my-team", "my-team.atlassian.net" or a full URL
    const trimmed = site.trim().replace(/\/+$/, "");
    let baseUrl = trimmed;
    if (!trimmed.startsWith("http")) {
      baseUrl = trimmed.includes(".")
        ? `https://${trimmed}`
        : `https://${trimmed}.atlassian.net`;
    }

    const response = await fetch(`${baseUrl}/rest/api/3/myself`, {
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
          error: `No Jira site found at ${baseUrl}`,
        };
      }
      return {
        success: false,
        error: `API validation failed: HTTP ${response.status}`,
      };
    }

    const user = (await response.json()) as JiraUser;
    if (!user.accountId) {
      return { success: false, error: "Failed to verify Jira connection" };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
