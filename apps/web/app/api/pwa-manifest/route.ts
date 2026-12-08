import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json(
    {
      name: 'Sky Payroll',
      short_name: 'Sky Payroll',
      description:
        'Canadian payroll processing, CPA-005 EFT disbursements, T4 slips, and time tracking for small businesses.',
      start_url: '/',
      display: 'standalone',
      background_color: '#2c1a08',
      theme_color: '#8b5e3c',
      orientation: 'portrait-primary',
      scope: '/',
      lang: 'en-CA',
      id: '/',
      categories: ['finance', 'productivity', 'business'],
      icons: [
        { src: '/icon-payroll-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
        { src: '/icon-payroll-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
      shortcuts: [
        { name: 'Pay Runs', short_name: 'Pay Runs', url: '/payroll', icons: [{ src: '/icon-payroll-192.png', sizes: '192x192' }] },
        { name: 'Employees', short_name: 'Employees', url: '/employees', icons: [{ src: '/icon-payroll-192.png', sizes: '192x192' }] },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } }
  );
}
