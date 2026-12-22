import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { FcmCredentials } from "../credentials";

type SendTopicNotificationResult =
  | {
      success: true;
      data: {
        messageId: string;
        target: string;
        dryRun: boolean;
      };
    }
  | { success: false; error: { message: string } };

export type SendTopicNotificationCoreInput = {
  topic?: string;
  condition?: string;
  title: string;
  body?: string;
  imageUrl?: string;
  data?: string;
  priority?: string;
  sound?: string;
  ttlSeconds?: number | string;
  androidChannelId?: string;
  webLink?: string;
  dryRun?: string;
};

export type SendTopicNotificationInput = StepInput &
  SendTopicNotificationCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: SendTopicNotificationCoreInput,
  credentials: FcmCredentials
): Promise<SendTopicNotificationResult> {
  type ServiceAccount = {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };

  type FcmResponse = {
    name?: string;
    error?: {
      message?: string;
      status?: string;
      details?: { errorCode?: string }[];
    };
  };

  const fail = (message: string) => ({
    success: false as const,
    error: { message },
  });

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

  // FCM only accepts string values in the data payload
  const parseData = (json: string): Record<string, string> | null => {
    try {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return null;
      }
      return Object.fromEntries(
        Object.entries(parsed).map(([key, value]) => [
          key,
          typeof value === "string" ? value : JSON.stringify(value),
        ])
      );
    } catch {
      return null;
    }
  };

  const buildMessage = (
    data: Record<string, string> | undefined,
    ttl: number | undefined
  ) => {
    const isHigh = input.priority !== "normal";
    const sound = input.sound === "none" ? undefined : "default";
    const imageUrl = input.imageUrl || undefined;

    return {
      notification: {
        title: input.title,
        body: input.body || undefined,
        image: imageUrl,
      },
      data,
      android: {
        priority: isHigh ? "HIGH" : "NORMAL",
        ttl: ttl === undefined ? undefined : `${ttl}s`,
        notification: {
          sound,
          channelId: input.androidChannelId || undefined,
        },
      },
      apns: {
        headers: {
          "apns-priority": isHigh ? "10" : "5",
          // APNs takes an absolute expiry, where 0 means deliver now or never
          "apns-expiration":
            ttl === undefined
              ? undefined
              : String(ttl && Math.floor(Date.now() / 1000) + ttl),
        },
        payload: {
          aps: { sound, "mutable-content": imageUrl ? 1 : undefined },
        },
        fcmOptions: imageUrl ? { image: imageUrl } : undefined,
      },
      webpush: {
        headers: {
          Urgency: isHigh ? "high" : "normal",
          TTL: ttl === undefined ? undefined : String(ttl),
        },
        fcmOptions: input.webLink ? { link: input.webLink } : undefined,
      },
    };
  };

  if (!credentials.FCM_SERVICE_ACCOUNT_JSON) {
    return fail(
      "FCM_SERVICE_ACCOUNT_JSON is not configured. Please add it in Project Integrations."
    );
  }

  const account = parseServiceAccount(credentials.FCM_SERVICE_ACCOUNT_JSON);
  const clientEmail = account?.client_email;
  const privateKey = account?.private_key;
  const projectId = credentials.FCM_PROJECT_ID || account?.project_id;
  if (!(clientEmail && privateKey && projectId)) {
    return fail(
      "FCM_SERVICE_ACCOUNT_JSON is not a valid service account key. Paste the full contents of the JSON file."
    );
  }

  if (!input.title) {
    return fail("Title is required");
  }

  const data = input.data?.trim() ? parseData(input.data) : undefined;
  if (data === null) {
    return fail('Data must be a JSON object, for example {"orderId": "123"}');
  }

  const hasTtl = input.ttlSeconds !== undefined && input.ttlSeconds !== "";
  const ttl = hasTtl ? Number(input.ttlSeconds) : undefined;
  if (
    ttl !== undefined &&
    !(Number.isInteger(ttl) && ttl >= 0 && ttl <= 2_419_200)
  ) {
    return fail(
      "Time to live must be a whole number of seconds between 0 and 2419200 (4 weeks)"
    );
  }

  const topic = input.topic?.trim().replace(/^\/topics\//, "");
  const condition = input.condition?.trim();
  if (Boolean(topic) === Boolean(condition)) {
    return fail("Set either a topic or a topic condition, but not both");
  }

  try {
    const accessToken = await getAccessToken(clientEmail, privateKey);
    const message = buildMessage(data, ttl);
    const dryRun = input.dryRun === "true";

    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          validateOnly: dryRun,
          message: { ...message, ...(topic ? { topic } : { condition }) },
        }),
      }
    );
    const result = (await response.json().catch(() => ({}))) as FcmResponse;
    if (!response.ok) {
      const errorCode =
        result.error?.details?.find((detail) => detail.errorCode)?.errorCode ||
        result.error?.status;
      const reason = [errorCode, result.error?.message]
        .filter(Boolean)
        .join(": ");
      return fail(
        `Failed to send topic notification: ${reason || `HTTP ${response.status}`}`
      );
    }

    return {
      success: true,
      data: {
        messageId: result.name || "",
        target: topic || condition || "",
        dryRun,
      },
    };
  } catch (error) {
    return fail(`Failed to send topic notification: ${getErrorMessage(error)}`);
  }
}

export async function sendTopicNotificationStep(
  input: SendTopicNotificationInput
): Promise<SendTopicNotificationResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
sendTopicNotificationStep.maxRetries = 0;

export const _integrationType = "fcm";
