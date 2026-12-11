import type {ReactNode} from "react";
import "./b-feature.css";

/* The feature card (Jose, Dec 8, 2026: "B + C"; the iPhone's FeatureSurface in Depth.swift). One per screen: Employee Home's
 * Next shift and Owner Home's Today. Deep teal with a soft mint light from the top right, a lit top rim and a deeper
 * shadow, so it is the screen's one focal point; every other card stays white. Under increased contrast or reduced
 * transparency it is solid deep teal with a firmer rim. Inside it the kit's ink, grey, line and teal tokens are swapped
 * for their on-deep values (b-feature.css), so kit rows, chips and links read on it without their own rules. */
export function BFeatureCard({id, title, trailing, children, label, busy}: {
  id: string;
  /** The card's heading (17/22 700, white). */
  title?: ReactNode;
  /** A short piece beside the title: the live dot, a relative day. */
  trailing?: ReactNode;
  children?: ReactNode;
  /** The section's name when it has no visible title (the loading shape). */
  label?: string;
  busy?: boolean;
}) {
  const headId = title ? `${id}-h` : undefined;
  return <section className="b-card b-feature" id={id} aria-labelledby={headId} aria-label={headId ? undefined : label} aria-busy={busy || undefined}>
    {title ? <div className="b-card__h b-feature__h"><h2 id={headId}>{title}</h2>{trailing ?? null}</div> : null}
    {children}
  </section>;
}

/** "Now": a green dot with two slow pulses, then still (a dot that never stops reads as an alert); none under reduced
 * motion. The iPhone's LiveChip. */
export function BLiveNow({children}: {children: ReactNode}) {
  return <span className="b-feature__live"><span className="b-feature__dot" aria-hidden="true" />{children}</span>;
}
