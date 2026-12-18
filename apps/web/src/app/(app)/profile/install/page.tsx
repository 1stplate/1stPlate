"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui";

type Device = "iphone" | "android" | "other";

const STEPS: Record<Exclude<Device, "other">, { title: string; steps: string[] }> = {
  iphone: {
    title: "iPhone and iPad",
    steps: [
      "Open 1stPlate in Safari.",
      "Tap the Share button (the square with an arrow pointing up).",
      "Scroll down and tap Add to Home Screen.",
      "Make sure Open as Web App is on, then tap Add.",
    ],
  },
  android: {
    title: "Android",
    steps: ["Open 1stPlate in Chrome.", "Tap the ⋮ menu at the top right.", "Tap Add to Home screen, then Install."],
  },
};

/** How to put 1stPlate on a phone's home screen so it opens like an app. */
export default function InstallPage() {
  // Read after mount: the server can't know the device.
  const [device, setDevice] = useState<Device>("other");
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- device checks only run in the browser
    setDevice(ios ? "iphone" : /Android/.test(ua) ? "android" : "other");
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
  }, []);

  const order: Exclude<Device, "other">[] = device === "android" ? ["android", "iphone"] : ["iphone", "android"];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Add to your phone" eyebrow={<Link href="/profile">Profile</Link>} />
      {installed ? (
        <p className="text-sm text-muted">You&apos;re already using 1stPlate from your home screen.</p>
      ) : (
        <p className="text-sm text-muted">
          1stPlate can sit on your home screen and open full screen, like an app. Nothing to download from an app store. On iPhone, this is also
          what lets routine reminders reach you.
        </p>
      )}
      {order.map((d) => (
        <section key={d} className="flex flex-col gap-3">
          <h2 className="label">
            {STEPS[d].title}
            {device === d && " · this device"}
          </h2>
          <ol className="flex list-decimal flex-col gap-2 rounded-xl border border-line bg-surface py-3 pr-4 pl-9 text-sm">
            {STEPS[d].steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
