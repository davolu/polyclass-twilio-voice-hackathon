import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Roboto_Flex } from "next/font/google";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

const roboto = Roboto_Flex({
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Polyclass — One class. Every language.",
  description:
    "A teacher speaks once. Students join by browser or phone and hear the lesson in their language, in the teacher's voice.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={roboto.className}>
        <SiteHeader />
        <main className="page">{children}</main>
      </body>
    </html>
  );
}
