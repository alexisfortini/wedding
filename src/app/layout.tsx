import type { Metadata } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import "./globals.css";
import AIChat from "@/components/AIChat";
import MotionProvider from "@/components/MotionProvider";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});


export const metadata: Metadata = {
  title: "Alexis & Kelsey | April 2027",
  description: "Join us for our wedding weekend in Indio, California.",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let supabaseOrigin: string | null = null;
  try {
    const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (rawUrl && !rawUrl.includes("placeholder")) {
      supabaseOrigin = new URL(rawUrl).origin;
    }
  } catch {
    supabaseOrigin = null;
  }

  return (
    <html
      lang="en"
      className={`${cormorant.variable} ${inter.variable} h-full antialiased`}
    >
      {supabaseOrigin && (
        <head>
          <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
        </head>
      )}
      <body className="min-h-full flex flex-col">
        <MotionProvider>
          {children}
          <AIChat />
        </MotionProvider>
      </body>
    </html>
  );
}

