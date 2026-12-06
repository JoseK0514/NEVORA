"use client";

import { useId, useState, type ReactNode } from "react";
import styles from "./help-disclosure.module.css";

export function HelpDisclosure({ className, rowClassName, title, label, children }: {
  className: string;
  rowClassName: string;
  title: string;
  label: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const triggerId = `${id}-trigger`;
  const [expanded, setExpanded] = useState(false);
  return <div className={className}>
    <button id={triggerId} type="button" className={`${rowClassName} ${styles.toggle}`}
      aria-label={title} aria-expanded={expanded}
      aria-controls={id} onClick={() => setExpanded(value => !value)}>
      {label}
    </button>
    <div id={id} role="region" aria-labelledby={triggerId} hidden={!expanded}>{children}</div>
  </div>;
}
