"use client";

import Link, { useLinkStatus } from "next/link";
import { useState } from "react";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { scheduleCopy } from "./schedule-copy";

export type CoverPickPerson = { employeeId: string; employeeName: string; detail: string; href?: string };

const SHOWN = 3;
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();

/** Announce navigation while the selected shift form opens. */
function ReviewLabel({reviewOnly}:{reviewOnly?:boolean}) {
  const { pending } = useLinkStatus();
  const t = scheduleCopy(usePortalLang()).cover;
  return <span role={pending ? "status" : undefined} aria-live="polite" aria-atomic="true">{pending ? t.opening : reviewOnly ? t.reviewReplacement : t.setHours}</span>;
}

/** Keep the selected person while showing more candidates. */
export function ScheduleCoverPick({ people, reviewOnly, repair }: { people: CoverPickPerson[]; repair?: boolean; reviewOnly?: boolean }) {
  const t = scheduleCopy(usePortalLang()).cover;
  const reviewingReplacement = reviewOnly || repair;
  const [chosen, setChosen] = useState(people[0]?.employeeId ?? "");
  const [all, setAll] = useState(false);
  const person = people.find(item => item.employeeId === chosen) ?? people[0];
  // The board's three best fits first; the rest open in place (the chosen one stays listed).
  const shown = all ? people : people.filter((item, index) => index < SHOWN || item.employeeId === chosen);
  return <>
    <fieldset className="c-cover__pick">
      <legend className="c-sr">{t.chooseWho}</legend>
      <ul className="c-rows">
        {shown.map((item, index) => <li key={item.employeeId} id={`coverage-candidate-${item.employeeId}`}>
          <label className="c-row c-cover__person">
            <input type="radio" className="c-cover__radio" name="coverPerson" value={item.employeeId} checked={chosen === item.employeeId} onChange={() => setChosen(item.employeeId)} />
            <span className="c-av c-av--l" aria-hidden="true">{initialsOf(item.employeeName)}</span>
            <span className="c-row__main">
              <span className="c-row__title c-row__title--b">{item.employeeName}</span>
              <span className="c-row__detail"><span>{item.detail}</span></span>
            </span>
            {/* R3: "Best fit" is plain grey text, not a teal pill (teal is for actions). */}
            {index === 0 ? <span className="c-meta c-cover__state">{t.bestFit}</span> : null}
          </label>
        </li>)}
      </ul>
      {shown.length < people.length ? <button type="button" className="c-cover__more" onClick={() => { setAll(true); const next = people.find((item, index) => index >= SHOWN && item.employeeId !== chosen); requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#coverage-candidate-${CSS.escape(next?.employeeId ?? "")} input`)?.focus()); }}>{t.showMore(people.length - shown.length)}</button> : null}
    </fieldset>
    {person?.href ? <div className="c-card__foot">
      <Link className="c-btn c-btn--full" href={person.href} prefetch={false} aria-label={reviewingReplacement ? t.reviewFor(person.employeeName) : t.setHoursFor(person.employeeName)}><ReviewLabel reviewOnly={reviewingReplacement} /></Link>
    </div> : null}
  </>;
}
