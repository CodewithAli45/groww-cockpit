import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Groww Cockpit",
  description: "A personal investing dashboard powered by Grow API and Supabase.",
  applicationName: "Groww Cockpit",
  appleWebApp: { capable: true, title: "Groww Cockpit", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#e6f0f5",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
