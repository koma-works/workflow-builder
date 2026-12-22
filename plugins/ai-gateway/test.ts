import { createGateway, generateText } from "ai";

export async function testAiGateway(credentials: Record<string, string>) {
  try {
    const apiKey = credentials.AI_GATEWAY_API_KEY;

    if (!apiKey) {
      return {
        success: false,
        error: "AI_GATEWAY_API_KEY is required",
      };
    }

    // Try a simple text generation to verify the API key works
    const gateway = createGateway({ apiKey });

    await generateText({
      model: gateway("openai/gpt-4o-mini"),
      prompt: "Say 'test' if you can read this.",
    });

    // The Vercel fields are optional, so only check them when they are filled in
    const token = credentials.VERCEL_TOKEN;
    if (token) {
      const teamId = credentials.VERCEL_TEAM_ID;
      const projectId = credentials.VERCEL_PROJECT_ID;
      if (!(teamId && projectId)) {
        return {
          success: false,
          error:
            "Run Coding Agent also needs the Vercel team ID and project ID",
        };
      }

      const response = await fetch(
        `https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}?teamId=${encodeURIComponent(teamId)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!response.ok) {
        return {
          success: false,
          error: `Vercel access token cannot open the project: HTTP ${response.status}`,
        };
      }
    }

    return {
      success: true,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
