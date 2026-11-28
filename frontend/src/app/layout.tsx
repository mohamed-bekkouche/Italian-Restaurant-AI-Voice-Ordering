
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bella Napoli - AI Voice Ordering",
  description:
    "AI voice ordering assistant for the Italian restaurant Bella Napoli.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
