import { redirect } from "next/navigation";

/** A workout routine kept its id when it became a template. */
export default async function OldRoutinePage({ params }: PageProps<"/fitness/routines/[id]">) {
  const { id } = await params;
  redirect(`/fitness/templates/${encodeURIComponent(id)}`);
}
