import { redirect } from "next/navigation";

export default async function RoutinePage({ params }: PageProps<"/fitness/routines/[id]">) {
  const { id } = await params;
  redirect(`/dashboard/routines/${encodeURIComponent(id)}`);
}
