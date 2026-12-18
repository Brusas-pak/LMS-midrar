// Which build is live. Built as a static file, so the 10-second checks from open pages cost no server work.
export function GET() {
  return Response.json({ v: process.env.APP_BUILD ?? '' });
}
