import 'server-only';
import { readOnboardingConfig, type EnabledConfig, type DisabledConfig } from '@/lib/onboarding/config.server';
import { registrationHttpHandlers, publicOnboardingConfig, SIGNUP_COOKIE } from '@/lib/onboarding/registration-http.server';
import { provisioningHttpHandlers } from '@/lib/onboarding/provisioning/http.server';
import { ownerActivationHttpHandlers } from '@/lib/onboarding/owner-activation-http.server';
import { runtimeControlStore } from '@/lib/onboarding/control-store.server';
import { verificationDelivery } from '@/lib/onboarding/verification-delivery.server';
import { readSignupAdmission, type SignupAdmission } from '@/lib/onboarding/admission.server';
import { validOnboardingToken } from '@/lib/onboarding/crypto.server';
import { isOperationId, validWorkspaceSlug } from '@/lib/onboarding/contracts';
import { nativeBoundary, nativeFailure, nativeJson } from '@/lib/native-api/http.server';

/**
 * Owner signup for the iPhone app. Each route is a thin adapter over the web's own onboarding handlers, so
 * registration, verification, provisioning, the bootstrap grant and Owner activation keep every rule, limit and
 * idempotency key they already have. Only the transport differs:
 * - the app sends no cookies; its signup session travels in `X-Nevora-Signup` and is checked as a 43-character token
 *   before the adapter hands it to the web handler as the signup cookie;
 * - verification returns that session in the reply body (`signupToken`, `signupExpiresAt`) instead of `Set-Cookie`;
 * - the grant returns the company's origin and the one-time activation proof instead of a browser URL;
 * - signup routes answer only on the signup origin, and activation only on a company's own origin.
 * The adapter builds the request the web handler sees with the same origin the request really reached, so the
 * handler's origin checks still run. The native boundary (no cookies, no Sec-Fetch-Site, JSON writes, no query)
 * replaces the browser's CSRF defences.
 */
export const SIGNUP_HEADER = 'x-nevora-signup';

type Handlers = {
  config: EnabledConfig | DisabledConfig;
  senderConfigured: boolean;
  admission: SignupAdmission;
  registration: ReturnType<typeof registrationHttpHandlers>;
  provisioning: ReturnType<typeof provisioningHttpHandlers>;
  activation: ReturnType<typeof ownerActivationHttpHandlers>;
};

function runtimeHandlers(): Handlers {
  const config = readOnboardingConfig();
  if (!config.enabled) {
    return { config, senderConfigured: false, admission: { mode: 'closed' }, registration: registrationHttpHandlers({ config }),
      provisioning: provisioningHttpHandlers({ config }), activation: ownerActivationHttpHandlers({ config }) };
  }
  const store = runtimeControlStore(config), delivery = verificationDelivery(process.env, config), admission = readSignupAdmission();
  return {
    config, senderConfigured: delivery !== null, admission,
    registration: registrationHttpHandlers({ config, store, delivery, admission }),
    provisioning: provisioningHttpHandlers({ config, store }),
    activation: ownerActivationHttpHandlers({ config, store }),
  };
}

/** Body as text, bounded; null when it is too large. */
async function bodyText(request: Request, limit: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > limit) return null;
  const text = await request.text();
  return Buffer.byteLength(text, 'utf8') > limit ? null : text;
}

/** The request the web handler sees: the same origin, path and body, the signup session as its cookie, and only the
 * edge-owned client address the registration limits use. */
function forward(request: Request, origin: string, path: string, init: { method: 'GET' | 'POST'; body?: string; session?: string }): Request {
  const headers = new Headers({ origin, host: new URL(origin).host });
  if (init.method === 'POST') headers.set('content-type', 'application/json');
  if (init.session) headers.set('cookie', `${SIGNUP_COOKIE}=${init.session}`);
  const address = request.headers.get('x-vercel-forwarded-for');
  if (address) headers.set('x-vercel-forwarded-for', address);
  return new Request(origin + path, { method: init.method, headers, body: init.body });
}

/** The web handler's JSON, with the native version marker and headers. Unreadable replies are unavailable. */
async function relay(response: Response, transform?: (body: Record<string, unknown>, status: number) => { body: Record<string, unknown>; status: number }): Promise<Response> {
  let body: unknown;
  try { body = await response.json(); } catch { return nativeFailure('unavailable', 503); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return nativeFailure('unavailable', 503);
  const shaped = transform ? transform(body as Record<string, unknown>, response.status) : { body: body as Record<string, unknown>, status: response.status };
  return nativeJson({ apiVersion: 1, ...shaped.body }, shaped.status);
}

export function nativeSignupHandlers(make: () => Handlers = runtimeHandlers) {
  /** Shared admission: the native boundary, then the signup origin. */
  function admit(request: Request, write: boolean): { handlers: Handlers; origin: string } | Response {
    const refused = nativeBoundary(request, write);
    if (refused) return refused;
    const handlers = make(), c = handlers.config;
    if (!c.enabled) return nativeJson({ apiVersion: 1, state: 'unavailable', reasonCode: 'ONBOARDING_DISABLED' }, 503);
    if (new URL(request.url).origin !== c.signupOrigin) return nativeFailure('not_found', 404);
    return { handlers, origin: c.signupOrigin };
  }
  /** The signup session from its header, or null when absent or not a well-formed token. */
  function session(request: Request): string | null {
    const value = request.headers.get(SIGNUP_HEADER);
    return validOnboardingToken(value) ? value : null;
  }
  const noSession = () => nativeJson({ apiVersion: 1, state: 'unavailable', reasonCode: 'AUTH_REQUIRED' }, 401);
  const tooLarge = () => nativeFailure('invalid', 413);

  return {
    /** GET signup: whether signup is open, and the policy versions the Owner accepts. */
    config(request: Request): Response {
      const admitted = admit(request, false);
      if (admitted instanceof Response) return admitted;
      const { handlers } = admitted;
      const open = publicOnboardingConfig(handlers.config, handlers.senderConfigured, handlers.admission.mode !== 'closed');
      return nativeJson({ apiVersion: 1, state: open.signupEnabled ? 'open' : 'closed', ...open });
    },

    /** POST signup/registration: send the verification email. */
    async register(request: Request): Promise<Response> {
      const admitted = admit(request, true);
      if (admitted instanceof Response) return admitted;
      const body = await bodyText(request, 4096);
      if (body === null) return tooLarge();
      return relay(await admitted.handlers.registration.request(forward(request, admitted.origin, '/api/onboarding/registrations', { method: 'POST', body })));
    },

    /** POST signup/verification: claim the emailed proof and receive the signup session in the body. */
    async verify(request: Request): Promise<Response> {
      const admitted = admit(request, true);
      if (admitted instanceof Response) return admitted;
      const body = await bodyText(request, 1024);
      if (body === null) return tooLarge();
      const ttlSeconds = admitted.handlers.config.enabled ? Math.floor(admitted.handlers.config.signupSessionTtlMs / 1000) : 0;
      const response = await admitted.handlers.registration.verify(forward(request, admitted.origin, '/api/onboarding/verification', { method: 'POST', body }));
      const cookie = response.headers.get('set-cookie') ?? '';
      const token = new RegExp(`^${SIGNUP_COOKIE}=([A-Za-z0-9_-]{43});`).exec(cookie)?.[1] ?? null;
      return relay(response, (b, status) => {
        if (b.state !== 'verified') return { body: b, status };
        // A verified reply without a readable session can't continue; the app replays the same operation.
        if (!token) return { body: { state: 'outcome_unknown' }, status: 202 };
        return { body: { ...b, signupToken: token, signupExpiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() }, status };
      });
    },

    /** GET signup/current: where this signup stands. */
    async current(request: Request): Promise<Response> {
      const admitted = admit(request, false);
      if (admitted instanceof Response) return admitted;
      const token = session(request);
      if (!token) return noSession();
      return relay(await admitted.handlers.provisioning.current(forward(request, admitted.origin, '/api/onboarding/registrations/current', { method: 'GET', session: token })));
    },

    /** POST signup/workspace: reserve the company and its first location, and start setting it up. */
    async createWorkspace(request: Request): Promise<Response> {
      const admitted = admit(request, true);
      if (admitted instanceof Response) return admitted;
      const token = session(request);
      if (!token) return noSession();
      const body = await bodyText(request, 16384);
      if (body === null) return tooLarge();
      return relay(await admitted.handlers.provisioning.request(forward(request, admitted.origin, '/api/onboarding/workspaces', { method: 'POST', body, session: token })));
    },

    /** GET signup/operations/:id: setup progress. `current` reads this signup's one company, so an app that lost the
     * operation ID (a relaunch mid-way) still finds it. */
    async operation(request: Request, operationId: string): Promise<Response> {
      const admitted = admit(request, false);
      if (admitted instanceof Response) return admitted;
      if (operationId !== 'current' && !isOperationId(operationId)) return nativeFailure('invalid', 400);
      const token = session(request);
      if (!token) return noSession();
      return relay(await admitted.handlers.provisioning.read(forward(request, admitted.origin, '/api/onboarding/operations/' + operationId.toLowerCase(), { method: 'GET', session: token }), operationId));
    },

    /** POST signup/owner-grant: the one-time proof that lets the Owner set a password at the new company. */
    async grant(request: Request): Promise<Response> {
      const admitted = admit(request, true);
      if (admitted instanceof Response) return admitted;
      const token = session(request);
      if (!token) return noSession();
      const body = await bodyText(request, 1024);
      if (body === null) return tooLarge();
      const config = admitted.handlers.config as EnabledConfig;
      return relay(await admitted.handlers.activation.grant(forward(request, admitted.origin, '/api/onboarding/bootstrap-grants', { method: 'POST', body, session: token })), (b, status) => {
        if (b.state !== 'ready') return { body: b, status };
        const ready = activationTarget(b.url, config.portalBaseDomain);
        return ready ? { body: { state: 'ready', ...ready }, status } : { body: { state: 'unavailable', reasonCode: 'SOURCE_UNAVAILABLE' }, status: 503 };
      });
    },

    /** POST signup/activation on the company's own origin: set the Owner's password. The Owner then signs in. */
    async activate(request: Request): Promise<Response> {
      const refused = nativeBoundary(request, true);
      if (refused) return refused;
      const handlers = make();
      if (!handlers.config.enabled) return nativeJson({ apiVersion: 1, state: 'unavailable', reasonCode: 'ONBOARDING_DISABLED' }, 503);
      const origin = new URL(request.url).origin;
      if (origin === handlers.config.signupOrigin) return nativeFailure('not_found', 404);
      const body = await bodyText(request, 2048);
      if (body === null) return tooLarge();
      return relay(await handlers.activation.activate(forward(request, origin, '/api/onboarding/owner-activation', { method: 'POST', body })));
    },
  };
}

/** The company origin and activation proof from the web's activation URL, accepted only as
 * `https://<slug>.<portal domain>/onboarding/activate#proof=…`; anything else is refused. */
export function activationTarget(value: unknown, portalBaseDomain: string): { origin: string; proof: string } | null {
  if (typeof value !== 'string' || value.length > 6000) return null;
  try {
    const url = new URL(value), slug = url.hostname.endsWith('.' + portalBaseDomain) ? url.hostname.slice(0, -(portalBaseDomain.length + 1)) : '';
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.pathname !== '/onboarding/activate' || !validWorkspaceSlug(slug)) return null;
    const proof = new URLSearchParams(url.hash.slice(1)).get('proof');
    return proof && proof.length <= 4000 && /^[A-Za-z0-9._-]+$/.test(proof) ? { origin: url.origin, proof } : null;
  } catch { return null; }
}
