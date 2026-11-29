import { redirect } from "next/navigation";

/** Templates are listed on the Workout screen. */
export default function TemplatesPage() {
  redirect("/fitness/workout");
}
