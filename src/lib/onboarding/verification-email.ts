import { emailActionDeadline, renderTransactionalEmail } from '../auth/transactional-email';

export function verificationEmail(link: string, expiresAt: string) {
  return renderTransactionalEmail({
    subject: 'Verify your email for NEVORA',
    preview: 'Confirm this address to continue setting up your business.',
    link,
    heading: 'Verify your email',
    body: ['Confirm this address to continue setting up your business in NEVORA.'],
    action: 'Verify my email',
    timing: emailActionDeadline(expiresAt),
    help: 'If you did not request this email, you can ignore it.',
  });
}
