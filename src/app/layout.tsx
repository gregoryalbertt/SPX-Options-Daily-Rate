import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'SPX Trade Filter',
  description: 'Daily pre-market SPX options trading filter for 3DTE positions',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#fff' }}>{children}</body>
    </html>
  );
}
