import { RouteSkeleton } from "@/components/route-skeleton";

/** Owner Profile waiting states (Dec 1, 2026): Change password's own placeholder (it borrowed Profile's, which said
 * "Loading profile…" and drew Profile's shape). */
export default function Loading() {
  return <RouteSkeleton route="password" label="the password form" shape="cards" />;
}
