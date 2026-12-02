import { RouteSkeleton } from "@/components/route-skeleton";

/** Owner Profile waiting states (Dec 1, 2026): Edit's own placeholder. Without it a move from Profile to Edit kept
 * Profile on screen with no sign of the page on its way (Profile's placeholder covers arriving at Profile only). */
export default function Loading() {
  return <RouteSkeleton route="profile-edit" label="your details" shape="cards" />;
}
