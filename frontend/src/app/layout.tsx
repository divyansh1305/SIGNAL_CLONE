// Root layout: font, page metadata and the stylesheets (imported in order).
import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
// Order matters: later files refine earlier ones (e.g. phone layout overrides).
import "@/styles/tokens-base.css";
import "@/styles/controls.css";
import "@/styles/shell.css";
import "@/styles/conversation.css";
import "@/styles/overlays.css";
import "@/styles/settings.css";
import "@/styles/splash.css";
import "@/styles/responsive.css";
import "@/styles/settings-extra.css";
import "@/styles/rich-messages.css";
import "@/styles/onboarding.css";
import "@/styles/phone-layout.css";
import "@/styles/message-types.css";
import "@/styles/phone-settings.css";
import "@/styles/pickers-grouplink.css";
import "@/styles/stories.css";
import "@/styles/linked-devices.css";

export const metadata: Metadata = {
  title: "Signal Clone",
  description: "A Signal-style private messenger — SDE full-stack assignment",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2c6bed" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
