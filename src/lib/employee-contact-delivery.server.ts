import 'server-only';
import {publicWorkspaceToken} from './workspace-routing/token-envelope.server';
import {validatedMailTransport} from './auth/mail-transport.server';
import {contactEmailConfirmEmail,type AccountEmail,type AccountEmailContext} from './auth/account-email-copy';
import {localRequest} from './dev/local-only';
import {CONTACT_EMAIL_LINK_LIFETIME_SECONDS,EMPLOYEE_CONTACT_CONFIRM_PATH} from './employee-contact';
// Erased in production; avoid top-level await in CLI imports.
const developmentCapture:typeof import('./dev/capture-gate.cjs')|null=process.env.NODE_ENV!=='production'?require('./dev/capture-gate.cjs'):null;

/** Sends the link that confirms a new contact email (Jose, Nov 30, 2026). */
export type ContactEmailDelivery = {
  confirm: (email: string, proof: string, context: AccountEmailContext) => Promise<void>;
};

/** Where account email goes: local capture when it is requested (never falling through to live mail), otherwise the
 * configured SMTP transport. null when this company can't send account email. Shared with the Owner sign-in email
 * change (owner-email-delivery.server.ts). */
export function accountEmailChannel(env: Record<string, string | undefined> = process.env, requestHeaders?: Pick<Headers, 'get'>):
  {origin: string; send: (email: string, message: AccountEmail) => Promise<void>} | null {
  let channel: {origin: string; send: (email: string, message: AccountEmail) => Promise<void>} | null = null;
  if (process.env.NODE_ENV !== 'production' && developmentCapture) {
    const directory = developmentCapture.captureDirectory(env);
    if (directory === null) return null;
    if (directory !== undefined) {
      if (!requestHeaders || !localRequest(requestHeaders)) return null;
      const capturedEnv = {...env};
      channel = {origin: new URL(env.FUEL_PORTAL_ORIGIN!).origin, async send(email, message) {
        const captured = (await import('./dev/capture.server')).devAccountEmailCapture(capturedEnv, requestHeaders);
        if (!captured) throw Error('Local account email capture is unavailable');
        await captured.send(email, message);
      }};
    }
  }
  if (!channel) {
    const mail = validatedMailTransport(env);
    if (!mail) return null;
    channel = {origin: mail.origin, async send(email, message) { await mail.sendRegistered(email, message.subject, message.text, message.html); }};
  }
  return channel;
}

/** The contact email link, through accountEmailChannel. null: this company can't send account email, so an
 * email change can't be offered. The link's bearer sits in the URL fragment; the confirm page posts it only when the
 * person presses Confirm, so a mail scanner that opens the link changes nothing. */
export function contactEmailDelivery(env: Record<string, string | undefined> = process.env, requestHeaders?: Pick<Headers, 'get'>): ContactEmailDelivery | null {
  const channel = accountEmailChannel(env, requestHeaders);
  if (!channel) return null;
  const {origin, send} = channel;
  return {
    async confirm(email, proof, context) {
      const expires = context.expiresAt ? Date.parse(context.expiresAt) : Date.now() + CONTACT_EMAIL_LINK_LIFETIME_SECONDS * 1000;
      const sealed = await publicWorkspaceToken('EMAIL_CHANGE', proof, expires);
      await send(email, contactEmailConfirmEmail(`${origin}${EMPLOYEE_CONTACT_CONFIRM_PATH}#proof=${sealed}`, context));
    },
  };
}
