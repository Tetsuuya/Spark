import type { Metadata, Viewport } from "next";
import { Figtree, Gabarito } from "next/font/google";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const gabarito = Gabarito({ variable: "--font-gabarito", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Spark - Voice Chat",
  description: "Connect with random strangers through anonymous voice chat. Match by interests, talk freely.",
};

export const viewport: Viewport = {
  themeColor: "#262a3b",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${figtree.variable} ${gabarito.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
