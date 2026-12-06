"use client";

import { useId, useState, type ReactNode } from "react";

export function HelpDisclosure({ className, rowClassName, label, children }: {
  className: string;
  rowClassName: string;
  label: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return <details className={className} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary className={rowClassName} role="button" aria-expanded={expanded} aria-controls={id}>
      {label}
    </summary>
    <div id={id}>{children}</div>
  </details>;
}
