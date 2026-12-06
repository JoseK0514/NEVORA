"use client";

import { useEffect, useRef } from "react";

/** The class that gives a phone page's back control its own row below the shell's header tools. */
export const BACK_FIT_CLASS = "b-screen--back-fit";

/** True when the back control and the header tools overlap on the same row. */
export function backOverlapsTools(back: DOMRect, tools: DOMRect, gap = 4): boolean {
  if (!tools.width || !back.width) return false;
  return back.right > tools.left - gap && back.left < tools.right && back.bottom > tools.top && back.top < tools.bottom;
}

/* Codex review of 36042a715: with large text a phone page's back label ran under Search. The back control sits on the
 * header's row and keeps that place while it fits; when larger text, a longer label or a narrow screen makes it reach
 * the header tools, this moves it to its own row below them (the same layout as BScreen's backBelowTools). It measures
 * again when the label or the screen changes size, so it follows text size changes without a reload. */
export function BackFit() {
  const probe = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const screen = probe.current?.parentElement;
    const back = screen?.querySelector<HTMLElement>(".b-back");
    if (!screen || !back) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const tools = document.querySelector<HTMLElement>(".mobile-header-actions");
        screen.classList.remove(BACK_FIT_CLASS);
        if (!tools || getComputedStyle(back).position !== "absolute") return;
        if (backOverlapsTools(back.getBoundingClientRect(), tools.getBoundingClientRect())) screen.classList.add(BACK_FIT_CLASS);
      });
    };
    fit();
    // Watch only the back control and the header tools: their sizes follow text size and labels, never the page's
    // content height. Observing the root element raised "ResizeObserver loop completed" on pages where another
    // observer (HoldHeight) changes a height inside its callback; the window resize event covers width changes.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    observer?.observe(back);
    const tools = document.querySelector<HTMLElement>(".mobile-header-actions");
    if (tools) observer?.observe(tools);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", fit);
      screen.classList.remove(BACK_FIT_CLASS);
    };
  }, []);
  return <span ref={probe} hidden />;
}
