"use client";

import { use } from "react";
import { ProgramPage } from "@/components/program-view";

export default function Page({ params }: PageProps<"/fitness/programs/[id]">) {
  const { id } = use(params);
  return <ProgramPage key={id} id={id} />;
}
