import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "1stplate",
  description: "Open-source training, nutrition and wellbeing tracking you can self-host.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
