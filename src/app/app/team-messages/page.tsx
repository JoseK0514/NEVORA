import { BCard, BHero, BState } from '@/components/owner-b/b-kit';
import { CorpPage, CorpRetryButton } from '@/components/corp/corp';
import { TeamMessages } from '@/components/team-messages/team-messages';
import { teamMessagesCopy } from '@/components/team-messages/copy';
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
  const access = enabled ? await readConversations(proof, { kind: 'CONTEXT', employeeCursor: null, locationCursor: null }) : null;
  const unavailable = access?.state === 'unavailable';
  return <CorpPage className="c-page--narrow" labelledBy="team-messages-title" lang={lang}>
    {access?.state === 'ready'
      ? <TeamMessages key={access.authority} authority={access.authority} viewer={proof.employee.id} lang={lang} timeZone={(await getWorkspace()).timeZone} />
      : <div className="tm-page">
        <BHero title={t.title} titleId="team-messages-title" />
        <div className="tm-content"><BCard>
          <BState kind={unavailable ? 'failed' : 'locked'} title={!enabled ? t.disabled : unavailable ? t.failed : t.denied}
            line={unavailable ? undefined : t.deniedLine}
            action={unavailable ? undefined : { label: t.home, href: '/app' }}>
            {unavailable && <CorpRetryButton>{t.retry}</CorpRetryButton>}
          </BState>
        </BCard></div>
      </div>}
  </CorpPage>;
}
