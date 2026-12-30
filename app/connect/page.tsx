import { headers } from "next/headers";
import { ConnectConsent } from "@/components/connect/connect-consent";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { auth } from "@/lib/auth";
import { readConnectRequest } from "@/lib/mcp/connect-request";

function toSearchParams(
  values: Record<string, string | string[] | undefined>
): URLSearchParams {
  return new URLSearchParams(
    Object.entries(values).flatMap(([name, value]) =>
      [value ?? []].flat().map((item) => [name, item])
    )
  );
}

export default async function ConnectPage({
  searchParams,
}: PageProps<"/connect">) {
  const [search, session] = await Promise.all([
    searchParams,
    headers().then((list) => auth.api.getSession({ headers: list })),
  ]);
  const request = session?.user
    ? await readConnectRequest(toSearchParams(search))
    : null;
  if (!(session?.user && request)) {
    return (
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="display text-2xl">
            This request is no longer valid
          </CardTitle>
          <CardDescription>
            Go back to your app and connect it again.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return <ConnectConsent email={session.user.email} request={request} />;
}
