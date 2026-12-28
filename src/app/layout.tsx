import type { Metadata } from "next";
import "./globals.css";

const panelName = process.env.NEXT_PUBLIC_PANEL_NAME || "HostPanel";

export const metadata: Metadata = {
  title: `${panelName} — Web Hosting Control Panel`,
  description: "Panel manajemen web hosting PHP yang aman dan cepat",
};

const themeInitScript = `
(function() {
  try {
    var t = localStorage.getItem('hp-theme');
    if (t === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
