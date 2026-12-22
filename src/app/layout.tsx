import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { APP_NAME, APP_SHORT_NAME } from "@/components/brand";
import { ColorTokens } from "@/components/color-tokens";
import { Providers } from "@/components/providers";
import { SentryDsn } from "@/components/sentry-dsn";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_SHORT_NAME}` },
  description: "Risotto Racing Club training and health dashboard, powered by Garmin Connect data",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <ColorTokens />
      </head>
      <body className="min-h-full">
        <Providers>
          {children}
          <Toaster />
          <Suspense>
            <SentryDsn />
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}
