import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShiftTag | Hotel Staffing",
  description: "Temporary shift staffing for independent hotels.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <html lang="en"><head nonce={nonce} /><body>{children}</body></html>;
}
