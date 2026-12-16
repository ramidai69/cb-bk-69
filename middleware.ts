import { NextRequest, NextResponse } from 'next/server';

export function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const brand = (searchParams.get('brand') || '').trim().toLowerCase();
  const viewMode = (searchParams.get('view') || '').trim().toLowerCase();

  // Keep Dashen SuperApp receipts and explicit HTML preview (?view=html) untouched
  if (brand === 'dashen' || viewMode === 'html') {
    return NextResponse.next();
  }

  // Only intercept direct receipt page entries (/r/<id>, /official-receipt, /aureceipt)
  if (pathname.startsWith('/r/')) {
    const rawId = decodeURIComponent(pathname.slice(3).split('/')[0] || '').trim();
    const targetUrl = req.nextUrl.clone();
    targetUrl.pathname = '/api/receipt/download';
    if (rawId && !targetUrl.searchParams.get('TID') && !targetUrl.searchParams.get('ref')) {
      targetUrl.searchParams.set('TID', rawId);
    }
    if (!targetUrl.searchParams.get('format')) {
      targetUrl.searchParams.set('format', 'pdf');
    }
    return NextResponse.rewrite(targetUrl);
  }

  if (pathname === '/official-receipt' || pathname === '/aureceipt') {
    const targetUrl = req.nextUrl.clone();
    targetUrl.pathname = '/api/receipt/download';
    if (!targetUrl.searchParams.get('format')) {
      targetUrl.searchParams.set('format', 'pdf');
    }
    return NextResponse.rewrite(targetUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/r/:path*', '/official-receipt', '/aureceipt'],
};
