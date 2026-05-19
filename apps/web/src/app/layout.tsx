import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { SessionProvider } from "@/components/providers/session-provider";
import { TRPCProvider } from "@/lib/trpc/react";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "AlphaTV — Open Source AI Video Creation",
  description: "Open source AI video creation platform with customizable API gateway and node-based workflow.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans antialiased">
        <NextIntlClientProvider messages={messages}>
          <SessionProvider>
            <TRPCProvider>
              <ThemeProvider>
                {children}
                <Toaster richColors position="bottom-right" />
              </ThemeProvider>
            </TRPCProvider>
          </SessionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
