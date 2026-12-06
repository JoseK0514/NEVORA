import type { Metadata } from "next";
import { QuietLegalDocumentPage } from "@/components/legal/policy-page";
import { POLICY_COPY } from "@/components/legal/policy-copy";
import { readPolicyNavigation } from "@/lib/legal/policy-navigation.server";
import type { PolicyPageProps } from "@/lib/legal/policy-navigation";
import { PRIVACY } from "@/lib/legal/policies";

export async function generateMetadata(props: PolicyPageProps = {}): Promise<Metadata> {
  return { title: POLICY_COPY[(await readPolicyNavigation(props)).lang].metaTitle.privacy };
}

/** The page follows the sign-in language (its chrome only; the document stays in English), so it reads the request. */
export default async function Page(props: PolicyPageProps = {}) {
  return QuietLegalDocumentPage({ doc: PRIVACY, ...await readPolicyNavigation(props) });
}
