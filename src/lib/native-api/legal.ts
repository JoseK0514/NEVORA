import { POLICY_DOCUMENTS, POLICY_FACTS, POLICY_VERSION, type Block, type Inline, type PolicyDocument } from '@/lib/legal/policies';

/* The public policies for the iPhone app, from the same documents the web's /privacy, /terms, /support and
 * /account-deletion pages render, so the app and the App Store's links always say the same words. Facts are filled in
 * here; one without a value shows the web's [CONFIRM_…] marker (only reachable where policiesVisible() allows drafts). */

export type NativeLegalSlug = PolicyDocument['slug'];
/** One run of text. href is a site path ("/privacy") or a mailto: link; the app decides how to open it. */
export type NativeLegalRun = { text: string; href?: string; strong?: true };
export type NativeLegalBlock = { kind: 'paragraph'; runs: NativeLegalRun[] } | { kind: 'list'; items: NativeLegalRun[][] };
export type NativeLegalDocument = {
  slug: NativeLegalSlug;
  title: string;
  summary: string;
  /** Shown under the title for Privacy and Terms, which carry an effective date. */
  effectiveDate: string | null;
  version: string;
  sections: { heading: string; blocks: NativeLegalBlock[] }[];
};

export function nativeLegalSlug(value: string): NativeLegalSlug | null {
  return POLICY_DOCUMENTS.find(doc => doc.slug === value)?.slug ?? null;
}

function run(inline: Inline, facts: Record<string, string | null>): NativeLegalRun {
  if (typeof inline === 'string') return { text: inline };
  if ('fact' in inline) return { text: facts[inline.fact]?.trim() || `[CONFIRM_${inline.fact}]` };
  if ('href' in inline) return { text: inline.text, href: inline.href };
  return { text: inline.strong, strong: true };
}

function block(value: Block, facts: Record<string, string | null>): NativeLegalBlock {
  return 'p' in value
    ? { kind: 'paragraph', runs: value.p.map(inline => run(inline, facts)) }
    : { kind: 'list', items: value.list.map(item => item.map(inline => run(inline, facts))) };
}

export function projectLegalDocument(slug: NativeLegalSlug, facts: Record<string, string | null> = POLICY_FACTS): NativeLegalDocument {
  const doc = POLICY_DOCUMENTS.find(candidate => candidate.slug === slug)!;
  return {
    slug: doc.slug,
    title: doc.title,
    summary: doc.summary,
    effectiveDate: doc.effective ? facts.EFFECTIVE_DATE?.trim() || '[CONFIRM_EFFECTIVE_DATE]' : null,
    version: POLICY_VERSION,
    sections: doc.sections.map(section => ({ heading: section.heading, blocks: section.blocks.map(value => block(value, facts)) })),
  };
}
