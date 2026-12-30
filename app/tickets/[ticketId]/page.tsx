import { CustomTicketPage } from "@/components/tickets/custom-ticket-page";

export default async function Page({
  params,
}: {
  params: Promise<{ ticketId: string }>;
}) {
  const { ticketId } = await params;
  return <CustomTicketPage ticketId={ticketId} />;
}
