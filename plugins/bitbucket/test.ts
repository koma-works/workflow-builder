const BITBUCKET_API_URL = "https://api.bitbucket.org/2.0";

type BitbucketUser = {
  uuid?: string;
  display_name?: string;
};

export async function testBitbucket(credentials: Record<string, string>) {
  try {
    const token = credentials.BITBUCKET_API_TOKEN;
    const email = credentials.BITBUCKET_EMAIL;
    const workspace = credentials.BITBUCKET_WORKSPACE;

    if (!token) {
      return {
        success: false,
        error: "BITBUCKET_API_TOKEN is required",
      };
    }

    const authorization = email
      ? `Basic ${btoa(`${email}:${token}`)}`
      : `Bearer ${token}`;

    // Personal API tokens can read the current user. Workspace and repository
    // access tokens have no user, so for those we check the workspace instead.
    const url = email
      ? `${BITBUCKET_API_URL}/user`
      : `${BITBUCKET_API_URL}/repositories/${encodeURIComponent(workspace ?? "")}?pagelen=1`;

    if (!(email || workspace)) {
      return {
        success: false,
        error:
          "Provide your Atlassian account email (for API tokens) or a default workspace (for access tokens)",
      };
    }

    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: authorization,
      },
    });

    if (!response.ok) {
      if (response.status === 401) {
        return {
          success: false,
          error:
            "Invalid credentials. Check your Atlassian email and Bitbucket API token.",
        };
      }
      if (response.status === 403) {
        return {
          success: false,
          error:
            "The token is valid but lacks the required scopes (read:user:bitbucket, read:repository:bitbucket).",
        };
      }
      return {
        success: false,
        error: `API validation failed: HTTP ${response.status}`,
      };
    }

    if (email) {
      const user = (await response.json()) as BitbucketUser;
      if (!user.uuid) {
        return {
          success: false,
          error: "Failed to verify Bitbucket connection",
        };
      }
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
