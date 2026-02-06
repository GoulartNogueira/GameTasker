import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GameTasker - Your Personal Task Manager",
  description: "A modern task management app with nested tasks, priorities, tags, and due dates",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
