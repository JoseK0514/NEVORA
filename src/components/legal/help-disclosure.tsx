"use client";

import { useId, useState, type ReactNode } from "react";
import styles from "./help-disclosure.module.css";

export function HelpDisclosure({ className, rowClassName, label, children }: {
  className: string;
  rowClassName: string;
  label: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return <div className={className}>
    <button type="button" className={`${rowClassName} ${styles.toggle}`} aria-expanded={expanded}
      aria-controls={id} onClick={() => setExpanded(value => !value)}>
      {label}
    </button>
    <div id={id} hidden={!expanded}>{children}</div>
  </div>;
}
