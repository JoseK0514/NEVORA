import { RouteSkeleton } from "@/components/route-skeleton";

/** Fuel review (Dec 2, 2026): the same loading frame as Updates, whose band and cards this page now shares. */
export default function Loading() {
  return <RouteSkeleton route="updates" label="team messages" shape="list" band={128} overlap={false} />;
}
