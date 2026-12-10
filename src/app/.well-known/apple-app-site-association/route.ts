export function GET() {
  const appId = process.env.NEVORA_IOS_INVITATION_APP_ID;
  if (!appId || !/^[A-Z0-9]{10}\.com\.velani\.nevora(?:\.employee\.development)?$/.test(appId)) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  return Response.json(
    { applinks: { details: [{ appIDs: [appId], components: [{ "/": "/activate" }] }] } },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
