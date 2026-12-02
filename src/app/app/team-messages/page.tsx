import { BCard, BState } from '@/components/owner-b/b-kit';
import { CorpRetryButton } from '@/components/corp/corp';
import { ManagerMessagesPage } from '@/components/messages-manager-b';
import { TeamMessages } from '@/components/team-messages/team-messages';
import { teamMessagesCopy, type MessagesRole } from '@/components/team-messages/copy';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { readConversations } from '@/lib/conversations/service.server';
import { getWorkspace } from '@/lib/data/workspaces';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { moduleEnabled } from '@/lib/workspace-presentation/current.server';
import '@/components/team-messages/team-messages.css';

export async function generateMetadata() {
  return { title: teamMessagesCopy[await readPageLang()].title };
}

export default async function TeamMessagesPage() {
  const [proof, lang, enabled] = await Promise.all([requireSessionMutationProof(), readPageLang(), moduleEnabled('updates')]);
  const t = teamMessagesCopy[lang];
  const role = proof.employee.role as MessagesRole;
  const access = enabled ? await readConversations(proof, { kind: 'CONTEXT', employeeCursor: null, locationCursor: null }) : null;
  if (access?.state === 'ready') {
    return <TeamMessages key={access.authority} authority={access.authority} viewer={proof.employee.id} role={role} lang={lang}
      timeZone={(await getWorkspace()).timeZone} />;
  }
  const unavailable = access?.state === 'unavailable';
  // Turned off: each role gets its own next step (the Owner can turn it on; others ask). No access: who to ask.
  return <ManagerMessagesPage className="tm-page" lang={lang} titleId="team-messages-title" title={t.title} back={{ href: '/app/more', label: t.more }}
    cards={<BCard>
      <BState kind={unavailable ? 'failed' : 'locked'} title={!enabled ? t.disabled : unavailable ? t.failed : t.denied}
        line={unavailable ? undefined : !enabled ? t.offLine(role) : t.deniedLine(role)}
        action={unavailable ? undefined : !enabled && role === 'OWNER' ? { label: t.openFeatures, href: '/app/settings/features' } : { label: t.home, href: '/app' }}>
        {unavailable && <CorpRetryButton>{t.retry}</CorpRetryButton>}
      </BState>
    </BCard>} />;
}
