import Link from "next/link";
import {
  isCustomProject,
  type Project,
  type Ticket,
} from "@/lib/projects-shared";

/** Key and title. A custom ticket opens in this app, others in a new tab. */
export function TicketLink({
  ticket,
  project,
}: {
  ticket: Pick<Ticket, "key" | "summary" | "url">;
  project: Project;
}) {
  return (
    <Link
      className="line-clamp-2 font-medium hover:underline"
      href={ticket.url}
      title={ticket.summary}
      {...(!isCustomProject(project) && { rel: "noopener", target: "_blank" })}
    >
      <span className="mr-2 font-mono text-muted-foreground text-sm">
        {ticket.key}
      </span>
      {ticket.summary}
    </Link>
  );
}
