import type { Metadata, Viewport } from "next";
import IdleLock from "./idle-lock";
import "./globals.css";

export const metadata: Metadata = {
  title: "Groww Cockpit",
  description: "A personal investing dashboard powered by Grow API and Supabase.",
  applicationName: "Groww Cockpit",
  appleWebApp: { capable: true, title: "Groww Cockpit", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f7fbfd",
  width: "device-width",
  initialScale: 1,
};

const themeInitScript = `try{var t=localStorage.getItem("groww-cockpit-theme");if(t==="dark"||t==="light"){document.documentElement.dataset.theme=t;}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body><IdleLock enabled={true} />{children}</body>
    </html>
  );
}
