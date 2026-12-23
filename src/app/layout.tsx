import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaRegister from "@/components/PwaRegister";

export const metadata: Metadata = {
  title: "IHSPM — IHS Property Management | Enterprise Property Management System",
  description: "IHS Property Management enterprise platform: residential property management, leasing, sales, finance, maintenance and operations.",
  manifest: "/manifest.json",
  applicationName: "IHSPM",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "IHSPM" },
  icons: { icon: "/logo.webp", apple: "/logo.webp" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b2a5b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
