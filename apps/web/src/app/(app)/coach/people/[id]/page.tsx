"use client";

import { use } from "react";
import { PersonPage } from "@/components/person";

export default function Page({ params }: PageProps<"/coach/people/[id]">) {
  const { id } = use(params);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PersonPage id={id} />
    </div>
  );
}
