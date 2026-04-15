import type { Metadata } from 'next';
import { Be_Vietnam_Pro, Noto_Sans } from 'next/font/google';
import './globals.css';

const headingFont = Be_Vietnam_Pro({
  variable: '--font-heading',
  subsets: ['latin', 'vietnamese'],
  weight: ['600', '700', '800'],
});

const bodyFont = Noto_Sans({
  variable: '--font-body',
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Admin CMS Flash Sale',
  description: 'Bảng điều khiển demo cho hệ thống flash sale event-driven',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${headingFont.variable} ${bodyFont.variable} h-full antialiased`}
    >
      <body className="min-h-full">{children}</body>
    </html>
  );
}
