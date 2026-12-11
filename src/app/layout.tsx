import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Art of MakeUp",
  description: "Cinematic bridal and contemporary editorial makeup artistry.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-[#080808] text-[#f5f3ef] flex flex-col">
        {children}
      </body>
    </html>
  );
}
