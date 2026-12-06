import {logout} from '@/app/login/actions';
import {BrandWordmark} from '@/components/brand-mark';
import {NUVORA_BRAND} from '@/lib/brand';
import type {PortalLang} from '@/lib/i18n/portal-lang';
import type {NativePlatform} from '@/lib/native-shell/context';
import '@/app/not-found.css';
import './unsupported-role.css';
import {unsupportedRoleCopy} from './unsupported-role-copy';

export function UnsupportedNativeRole({platform, firstRelease, lang}: {
  platform: NativePlatform;
  firstRelease: boolean;
  lang: PortalLang;
}) {
  const copy = unsupportedRoleCopy[lang];
  const audience = firstRelease ? copy.firstRelease[platform] : copy.fullRelease.audience;
  const web = firstRelease ? copy.firstRelease.web : copy.fullRelease.web;

  return <main className="nf-page nu-page" lang={lang}>
    <header className="nf-band">
      <span className="nf-wordmark"><BrandWordmark/></span>
      <h1 id="native-unsupported-title">{copy.title}</h1>
    </header>
    <section className="nf-sheet" aria-labelledby="native-unsupported-title">
      <div className="nf-card">
        <p className="not-found-text">{audience}</p>
        <p className="not-found-text">{web}</p>
        <form action={logout}><button type="submit" className="nf-cta nu-signout">{copy.signOut}</button></form>
      </div>
      {/* Review B6 (NV-321): the band carries the wordmark; the footer is only the operator line. */}
      <footer className="nf-foot"><small>{NUVORA_BRAND.poweredBy}</small></footer>
    </section>
  </main>;
}
