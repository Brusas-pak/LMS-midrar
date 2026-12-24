/**
 * Digital Asset Links for the Android app (a Trusted Web Activity around this site).
 * Only public data: the app's package name and the SHA-256 fingerprint of its signing certificate,
 * both from the server env (ANDROID_APP_PACKAGE, ANDROID_APP_SHA256, several fingerprints comma separated).
 * Without them the list is empty, so no app is trusted.
 */
const FP = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function GET() {
  const pkg = process.env.ANDROID_APP_PACKAGE?.trim() ?? '';
  const prints = (process.env.ANDROID_APP_SHA256 ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => FP.test(s));
  const body =
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg) && prints.length
      ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: prints } }]
      : [];
  return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
