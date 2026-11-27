import type { MetadataRoute } from "next";

/**
 * Lets the app be added to a phone's home screen. Icons are rendered from the
 * mark in components/logo.tsx (see public/icon-*.png).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "1stplate",
    short_name: "1stplate",
    description: "Open-source training, nutrition and wellbeing tracking you can self-host.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#131313",
    theme_color: "#131313",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
