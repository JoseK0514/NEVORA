import Link from "next/link";
import { ToggleLeftIcon } from "@phosphor-icons/react/dist/ssr/ToggleLeft";
import type { ModuleId } from "@/lib/workspace-presentation/modules";
import type { PortalLang } from "@/lib/i18n/portal-lang";
import { CorpPage } from "./corp/corp";
import { BButtonLink, BState, BStateScreen } from "./owner-b/b-kit";
import { MODULE_OFF_COPY, moduleName } from "./module-off-copy";

/** Shown in place of a page whose module the company turned off (B2). */
/** `held`: Release 1 holds Company updates for every company; there is no switch to turn, so none is offered. */
/** `lang`: the person's language (signed-in Spanish); English when left out. */
/* Wave 3 (Dec 2, 2026, review finding 27): one Direction B state screen for every switched-off feature and every role,
 * drawn like the signed-in 404 and the closed pages (the teal band with the title, then one white card). The shell's phone
 * header (search, bell, profile) floats over the band as on every other page. The sentences and the single "Back to Home"
 * link are unchanged; an Owner still gets "Turn it on in Settings" as the card's one filled button. */
export function ModuleOff({ module, workspaceName, owner, held = false, lang = "en" }: { module: ModuleId; workspaceName?: string; owner: boolean; held?: boolean; lang?: PortalLang }) {
  const t = MODULE_OFF_COPY[lang], name = moduleName(module, lang), pay = module === "payStatements";
  const title = held ? t.heldTitle(name) : pay ? t.payOff : t.offTitle(name);
  const body = held ? t.heldBody(name.toLowerCase()) : t.offBody(workspaceName ?? t.company, name.toLowerCase());
  const turnOn = !held && owner;
  return <CorpPage className="c-page--narrow cm-module-off c-route-state--checking" labelledBy="module-off-title" lang={lang === "es" ? "es" : undefined}>
    <BStateScreen title={title} titleId="module-off-title">
      <BState kind="empty" icon={<ToggleLeftIcon weight="bold" />} line={body}>
        {!held && !owner ? <p className="b-statecard__s">{pay ? t.askOwner : t.askManager}</p> : null}
        <div className="b-state-actions b-closed-actions" data-module-off={module}>
          {turnOn ? <BButtonLink href={pay ? "/app/settings/features#module-payStatements" : "/app/settings/features"} kind="teal">{t.turnOn}</BButtonLink> : null}
          <Link className="b-closed-also" href="/app">{t.home}</Link>
        </div>
      </BState>
    </BStateScreen>
  </CorpPage>;
}
