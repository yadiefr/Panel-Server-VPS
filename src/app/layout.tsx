import type { Metadata } from "next";
import "./globals.css";

const panelName = process.env.NEXT_PUBLIC_PANEL_NAME || "HostPanel";

export const metadata: Metadata = {
  title: `${panelName} — Web Hosting Control Panel`,
  description: "Panel manajemen web hosting PHP yang aman dan cepat",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased">{children}</body>
    </html>
  );
}
