import { ProjectPage } from "@/components/projects/project-page";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ connection?: string; statuses?: string[]; assignee?: string }>;
}) {
  const [{ projectId }, { connection = "", statuses = null, assignee = null }] = await Promise.all([
    params,
    searchParams,
  ]);
  return <ProjectPage connection={connection} projectKey={projectId} statuses={statuses} assignee={assignee} />;
}
