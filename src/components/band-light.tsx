'use client';

import {useEffect, useRef} from 'react';
import {useServerInsertedHTML} from 'next/navigation';
import './band-light.css';

/* The band follows the time of day (Jose, Dec 8, 2026: "B + C", docs/product/employee-premium-direction-2026-12-08.md;
 * the iPhone's Depth.swift). Employee and Lead pages only: morning from 5 to 11 has a soft warm light at the top right,
 * day from 11 to 5 is the approved band, unchanged, and evening and night are a deeper teal with a cool glow. The hour is
 * the device's, as on the iPhone. The root carries `data-nv-light` (morning or night; nothing by day), set by a script in
 * the head before the first paint, so the band never flashes from day to night, and re-read each minute.
 * band-light.css paints it; prefers-contrast and prefers-reduced-transparency drop the glows. */

export type BandLight = 'morning' | 'day' | 'night';

/** Morning from 5:00 to 10:59, day from 11:00 to 16:59, night otherwise. */
export function bandLightAt(hour: number): BandLight {
  return hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : 'night';
}

const ATTR = 'nvLight';
/** Screenshots and browser tests pick a light with sessionStorage 'nv-band-light' (development builds only). */
const OVERRIDE = 'nv-band-light';

/** The head script: the same rule as bandLightAt, inlined so it runs before the page paints. */
export function bandLightSource(allowOverride: boolean) {
  const pick = allowOverride ? `var o=null;try{o=sessionStorage.getItem('${OVERRIDE}')}catch(e){}if(o==='morning'||o==='day'||o==='night'){l=o}` : '';
  return `(function(){var h=new Date().getHours();var l=h>=5&&h<11?'morning':h>=11&&h<17?'day':'night';${pick}`
    + `var r=document.documentElement;if(l==='day'){delete r.dataset.${ATTR}}else{r.dataset.${ATTR}=l}})();`;
}

function apply(light: BandLight) {
  const root = document.documentElement;
  if (light === 'day') delete root.dataset[ATTR]; else root.dataset[ATTR] = light;
}

function current(allowOverride: boolean): BandLight {
  if (allowOverride) {
    try {
      const value = window.sessionStorage.getItem(OVERRIDE);
      if (value === 'morning' || value === 'day' || value === 'night') return value;
    } catch { /* storage blocked: the clock decides */ }
  }
  return bandLightAt(new Date().getHours());
}

/** Mounted once in the signed-in shell for an Employee or Lead. Unmounting (another role signs in) restores the day band. */
export function BandLightClock() {
  const allowOverride = process.env.NODE_ENV !== 'production';
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script id="nv-band-light" dangerouslySetInnerHTML={{__html: bandLightSource(allowOverride)}} />;
  });
  useEffect(() => {
    apply(current(allowOverride));
    const timer = window.setInterval(() => apply(current(allowOverride)), 60_000);
    return () => {
      window.clearInterval(timer);
      delete document.documentElement.dataset[ATTR];
    };
  }, [allowOverride]);
  return null;
}
