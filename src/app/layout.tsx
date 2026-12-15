import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Groww Cockpit",
  description: "A personal investing dashboard powered by Grow API and Supabase.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
