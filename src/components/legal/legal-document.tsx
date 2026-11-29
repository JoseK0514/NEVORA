import { employeePolicyHref, policyHref, type PolicyReturnTo } from "@/lib/legal/policy-navigation";
import type { AuthLang } from "@/lib/auth-copy";
import "@/components/auth-premium/auth-b.css";
import "@/components/quiet/quiet.css";
import Link from "next/link";
import { POLICY_DOCUMENTS, POLICY_FACTS, type Block, type Inline, type PolicyDocument } from "@/lib/legal/policies";

type Navigation = { context?: 'employee'; fromDeletion?: boolean; policyReturnTo?: PolicyReturnTo; policyLang?: AuthLang };
function Run({ run, context, fromDeletion, policyReturnTo, policyLang }: { run: Inline } & Navigation) {
  if (typeof run === "string") return <>{run}</>;
  if ("fact" in run) {
    const value = POLICY_FACTS[run.fact];
    return value ? <>{value}</> : <mark className="legal-unresolved">[CONFIRM_{run.fact}]</mark>;
  }
  if ("strong" in run) return <strong>{run.strong}</strong>;
  const href = context === 'employee' && POLICY_DOCUMENTS.some(doc => `/${doc.slug}` === run.href) ? employeePolicyHref(run.href.slice(1), fromDeletion) : policyHref(run.href, policyReturnTo, policyLang);
  return href.startsWith("mailto:") ? <a href={href}>{run.text}</a> : <Link href={href}>{run.text}</Link>;
}

const Runs = ({ runs, ...navigation }: { runs: Inline[] } & Navigation) => <>{runs.map((run, index) => <Run key={index} run={run} {...navigation} />)}</>;

export function BlockView({ block, ...navigation }: { block: Block } & Navigation) {
  return "p" in block ? <p><Runs runs={block.p} {...navigation} /></p> : <ul>{block.list.map((item, index) => <li key={index}><Runs runs={item} {...navigation} /></li>)}</ul>;
}

export const policySlug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
export const shortTitle = (doc: PolicyDocument) => doc.slug === "account-deletion" ? "Account deletion" : doc.title;
