import type { Metadata } from "next";
import { StartPage } from "@/components/docs/pages/start";

export const metadata: Metadata = { title: "Docs" };

export default function Page() {
  return <StartPage />;
}
