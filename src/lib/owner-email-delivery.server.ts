import 'server-only';
import {publicWorkspaceToken} from './workspace-routing/token-envelope.server';
import {ownerEmailConfirmEmail,signInEmailChangedEmail,type AccountEmailContext} from './auth/account-email-copy';
import {accountEmailChannel} from './employee-contact-delivery.server';
import {OWNER_EMAIL_CONFIRM_PATH,OWNER_EMAIL_LINK_LIFETIME_SECONDS} from './owner-account';

/** The Owner sign-in email change's two messages (Jose, Dec 6, 2026, option A): the link to the new address, and the
 * notice to the old one once the change is confirmed. */
export type OwnerEmailDelivery = {
  confirm: (email: string, proof: string, context: AccountEmailContext) => Promise<void>;
  notifyChanged: (previousEmail: string, context: AccountEmailContext & {newEmail: string}) => Promise<void>;
};

/** Through the same channel as the contact email link: local capture when requested, else the configured SMTP
 * transport; null when this company can't send account email. The link's bearer sits in the URL fragment, and the
 * confirm page posts it only when the person presses Confirm, so a mail scanner that opens it changes nothing. */
export function ownerEmailDelivery(env: Record<string, string | undefined> = process.env, requestHeaders?: Pick<Headers, 'get'>): OwnerEmailDelivery | null {
  const channel = accountEmailChannel(env, requestHeaders);
  if (!channel) return null;
  const {origin, send} = channel;
  return {
    async confirm(email, proof, context) {
      const expires = context.expiresAt ? Date.parse(context.expiresAt) : Date.now() + OWNER_EMAIL_LINK_LIFETIME_SECONDS * 1000;
      const sealed = await publicWorkspaceToken('EMAIL_CHANGE', proof, expires);
      await send(email, ownerEmailConfirmEmail(`${origin}${OWNER_EMAIL_CONFIRM_PATH}#proof=${sealed}`, context));
    },
    async notifyChanged(previousEmail, context) {
      await send(previousEmail, signInEmailChangedEmail(origin, context));
    },
  };
}
