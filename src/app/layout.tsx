import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const playfair = localFont({
  src: [
    {
      path: "../fonts/playfair-display-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/playfair-display-500.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../fonts/playfair-display-400-italic.woff2",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-display",
  display: "swap",
});

const manrope = localFont({
  src: [
    {
      path: "../fonts/manrope-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/manrope-500.woff2",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--font-sans",
  display: "swap",
});

const alexBrush = localFont({
  src: [
    {
      path: "../fonts/alex-brush-400.woff2",
      weight: "400",
      style: "normal",
    },
  ],
  variable: "--font-script",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PRIYANKA MAKEOVER — The Anatomy of Beauty.",
  description:
    "Priyanka Makeover · Makeup artist, Jharkhand. Bridal and contemporary editorial beauty showcase.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${playfair.variable} ${manrope.variable} ${alexBrush.variable} h-full antialiased`}
    >
      <body className="min-h-full overflow-x-clip bg-[#0B0B0B] text-[#F4F0EA] flex flex-col">
        {children}
      </body>
    </html>
  );
}
