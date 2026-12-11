import { notFound } from "next/navigation";
import { CatchUpPreview } from "@/components/ui-preview/catch-up-preview";

export const metadata = { title: "Web catch-up · NEVORA sample preview", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Web catch-up evidence (Dec 9, 2026): the new Homes, drawings and offline sending on fictional data. No session,
 * database or live data. Development only, like /ui-preview/home. */
export default async function CatchUpPreviewPage({ searchParams }: { searchParams: Promise<{ view?: string; lang?: string }> }) {
  if (process.env.NODE_ENV !== "development" && process.env.NEVORA_UI_PREVIEW_ENABLED !== "1") notFound();
  const { view, lang } = await searchParams;
  return <CatchUpPreview view={view === "owner" || view === "states" || view === "timeoff" ? view : "employee"} lang={lang === "es" ? "es" : "en"} at={new Date().toISOString()} />;
}
