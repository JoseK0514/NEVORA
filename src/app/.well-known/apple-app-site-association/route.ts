import { readSignupOrigin } from "@/lib/onboarding/config.server";

const APP_ID = /^[A-Z0-9]{10}\.com\.velani\.nevora(?:\.employee\.development)?$/;

export function GET(request: Request) {
  const invitationId = process.env.NEVORA_IOS_INVITATION_APP_ID;
  const accountLinkId = process.env.NEVORA_IOS_ACCOUNT_LINK_APP_ID;
  const ids = [...new Set([invitationId, accountLinkId].filter((id): id is string => Boolean(id)))];

  if (!ids.length || ids.some(id => !APP_ID.test(id) || id.split(".")[0] !== ids[0].split(".")[0])) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const signupOrigin = readSignupOrigin(process.env);
  // The framework URL can carry the listener address behind a proxy. Use the requested host, as the signup page does.
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const onSignupOrigin = signupOrigin !== null && new URL(signupOrigin).host === host.toLowerCase();
  const details = ids.map(id => {
    // The account-link configuration opts the signup host into native verification.
    const components = id === accountLinkId && onSignupOrigin
      ? [{ "/": "/onboarding/verify" }]
      : [{ "/": "/activate" }];
    if (id === accountLinkId && !onSignupOrigin) components.push({ "/": "/reset-access" });
    if (id === invitationId && id === accountLinkId && onSignupOrigin) components.push({ "/": "/activate" });
    if (id === invitationId && id !== accountLinkId && accountLinkId && onSignupOrigin) {
      components.push({ "/": "/onboarding/verify" });
    }
    return { appIDs: [id], components };
  });

  return Response.json(
    { applinks: { details } },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
