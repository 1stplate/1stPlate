import { redirect } from "next/navigation";

/** Workout routines became templates, which live on the Workout screen. */
export default function OldRoutinesPage() {
  redirect("/fitness/workout");
}
