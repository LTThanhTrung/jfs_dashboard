import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Jin Fortune Spin · Admin',
  description: 'Manage items, buyback prices and funds of the Jin Fortune Spin machine on Ronin',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
