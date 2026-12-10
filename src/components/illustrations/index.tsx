import type {ReactNode} from "react";
import "./moment.css";

/* NEVORA's spot drawings (Jose adopted the set Dec 7, 2026; docs/design/illustrations/brief.md). They replace the six thin
 * line drawings the web had. One ink line, a soft wash and a speckle, the accent as currentColor so a company's colour
 * carries through. Each drawing is its own module in ./art, so a page ships only the one it shows.
 *
 * The rules are the iPhone's: one drawing per screen at most; never on Home or on a screen where people do their work
 * (a list with items in it); never a success drawing before the server confirms; never on loading or errors. Decorative:
 * the title beside it says what's true, so the drawing is hidden from screen readers. Under prefers-contrast: more the
 * wash and speckle go (the hc version); at 200% text it shrinks to 96px; it fades and rises 8px once, never under
 * reduced motion (moment.css). */

export type DrawingArt = {readonly name: string; readonly markup: string};

/** The drawing alone. Its markup is the repository's own SVG (./art), never user content. */
export function Drawing({art, className}: {art: DrawingArt; className?: string}) {
  return <svg className={className ? `nv-drawing ${className}` : "nv-drawing"} data-drawing={art.name} viewBox="0 0 240 200"
    aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{__html: art.markup}} />;
}

/** A calm, full-panel moment: the drawing, a title, one sentence and at most one action. `as` picks the title's element
 * so it fits the page's heading order; `status` announces it when it replaces content that was there. */
export function Moment({art, title, children, action, as: Title = "h2", status, id, className}: {
  art: DrawingArt; title: ReactNode; children?: ReactNode; action?: ReactNode;
  as?: "h2" | "h3" | "p"; status?: boolean; id?: string; className?: string;
}) {
  return <div className={className ? `nv-moment ${className}` : "nv-moment"} id={id} role={status ? "status" : undefined} data-moment={art.name}>
    <Drawing art={art} />
    <Title className="nv-moment__t">{title}</Title>
    {children ? <p className="nv-moment__l">{children}</p> : null}
    {action ? <div className="nv-moment__a">{action}</div> : null}
  </div>;
}
