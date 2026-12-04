import { NextResponse } from 'next/server';

// Served at /.well-known/assetlinks.json (see next.config.ts). Proves to Android that the
// Play Store app may open this site full screen (Trusted Web Activity), without a browser bar.
// Set in Vercel → Environment Variables:
//   ANDROID_PACKAGE_ID            e.g. app.vercel.mytrip_ledger
//   ANDROID_SHA256_FINGERPRINTS   one or more SHA-256 fingerprints, comma-separated
//                                 (from PWABuilder's assetlinks.json and Play Console → App signing)
export const dynamic = 'force-dynamic';

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_ID?.trim();
  const fps = (process.env.ANDROID_SHA256_FINGERPRINTS || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  const body = pkg && fps.length
    ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fps } }]
    : [];
  return NextResponse.json(body, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
