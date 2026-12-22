export async function testFcm(credentials: Record<string, string>) {
  type ServiceAccount = {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };

  // Parse errors can quote the input, so never surface them for the key file
  const parseServiceAccount = (json: string): ServiceAccount | null => {
    try {
      return JSON.parse(json) as ServiceAccount | null;
    } catch {
      return null;
    }
  };

  // Exchange a signed service account JWT for a short-lived access token
  const getAccessToken = async (
    clientEmail: string,
    privateKey: string
  ): Promise<string> => {
    const encode = (value: string) => Buffer.from(value).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${encode(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${encode(
      JSON.stringify({
        iss: clientEmail,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      })
    )}`;

    const signingKey = await crypto.subtle.importKey(
      "pkcs8",
      Buffer.from(privateKey.replace(/-----[^-]+-----|\s/g, ""), "base64"),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      signingKey,
      Buffer.from(unsigned)
    );

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${unsigned}.${Buffer.from(signature).toString("base64url")}`,
      }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!(response.ok && result.access_token)) {
      throw new Error(
        `Google rejected the service account: ${result.error_description || result.error || `HTTP ${response.status}`}`
      );
    }
    return result.access_token;
  };

  try {
    if (!credentials.FCM_SERVICE_ACCOUNT_JSON) {
      return { success: false, error: "FCM_SERVICE_ACCOUNT_JSON is required" };
    }

    const account = parseServiceAccount(credentials.FCM_SERVICE_ACCOUNT_JSON);
    const projectId = credentials.FCM_PROJECT_ID || account?.project_id;
    if (!(account?.client_email && account.private_key && projectId)) {
      return {
        success: false,
        error:
          "Not a valid service account key. Paste the full contents of the JSON file.",
      };
    }

    const accessToken = await getAccessToken(
      account.client_email,
      account.private_key
    );

    // validateOnly checks API access and permissions without delivering anything
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          validateOnly: true,
          message: {
            topic: "connection-test",
            notification: { title: "Connection test" },
          },
        }),
      }
    );

    if (!response.ok) {
      const result = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      return {
        success: false,
        error: result.error?.message || `API error: HTTP ${response.status}`,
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
