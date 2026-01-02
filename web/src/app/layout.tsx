import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Iris - Your Personal Translator",
  description: "Real-time translated subtitles for any video. Powered by AI.",
  keywords: ["translator", "subtitles", "real-time", "video", "translation", "AI"],
  authors: [{ name: "Iris Team" }],
  openGraph: {
    title: "Iris - Your Personal Translator",
    description: "Watch any video with real-time translated subtitles",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
