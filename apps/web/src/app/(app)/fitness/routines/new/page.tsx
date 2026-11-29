import { redirect } from "next/navigation";

export default function NewRoutinePage() {
  redirect("/dashboard/routines/new");
}
