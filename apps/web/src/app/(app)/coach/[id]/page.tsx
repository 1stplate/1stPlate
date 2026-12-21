"use client";

import { use } from "react";
import { ChatView } from "@/components/coach";

export default function CoachChatPage({ params }: PageProps<"/coach/[id]">) {
  const { id } = use(params);
  return <ChatView key={id} id={id} />;
}
