import type { Metadata } from "next";
import type { ReactNode } from "react";
import { brand } from "@/brand/config";

export const metadata: Metadata = {
  title: `Connect an app - ${brand.title}`,
  robots: { index: false },
};

/** The pages an AI app opens in the browser to connect to the MCP server */
export default function ConnectLayout({ children }: { children: ReactNode }) {
  return (
    <main className="pointer-events-auto flex min-h-dvh items-center justify-center bg-background p-6">
      {children}
    </main>
  );
}
