import { RouteSkeleton } from "@/components/route-skeleton";

/** A pushed Insights page: back row, title and one line, then cards. */
export default function Loading() {
  return <RouteSkeleton label="insights" shape="cards" band={216} overlap={false} />;
}
