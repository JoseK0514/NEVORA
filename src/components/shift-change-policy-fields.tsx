"use client";

import {useState,useSyncExternalStore} from "react";
import { SelectField } from "./select-field";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { shiftCopy } from "./shift-copy";
import type { ShiftChangePolicy } from "../lib/shift-changes/types";
import { PolicyForm, PolicyOrderError, PolicyCompletionInput } from "./wave-b-forms";
import { saveShiftChangePolicyAction } from "../app/app/schedule/settings/actions";

const subscribe=()=>()=>{};

export function ShiftChangePolicyFields({
  policy,
  canEdit,
}: {
  policy: ShiftChangePolicy | null;
  canEdit: boolean;
}) {
  const t = shiftCopy(usePortalLang()).policy;
  const ready=useSyncExternalStore(subscribe,()=>true,()=>false);
  const [drafts,setDrafts]=useState(()=>Object.fromEntries((["swap","coverage"] as const).map(scope=>[scope,{
    mode:policy?.[scope]?.mode??"",
    submissionAdvanceMinutes:String(policy?.[scope]?.submissionAdvanceMinutes??""),
    completionAdvanceMinutes:String(policy?.[scope]?.completionAdvanceMinutes??""),
  }])));
  function edit(scope:string,field:string,value:string){setDrafts(previous=>({...previous,[scope]:{...previous[scope],[field]:value}}));}
  return (
    // Phase 2 (C9, Nov 23, 2026): Trades and Coverage straight under the rule's row (the rule's row already names it), with
    // one line that matters: who sets them for a Manager, what happens before they are set for the Owner.
    <div className="c-rf-policy">
      <p className="c-rf-help">{canEdit ? t.ownerHelp : t.managerHelp}</p>
      {(["swap", "coverage"] as const).map((scope) => {
        const current = policy?.[scope];
        const content = (
          <>
            <input type="hidden" name="scope" value={scope} />
            <SelectField
              disabled={!ready}
              name="mode"
              label={t.approved}
              className="c-field c-rf-selectfield"
              value={drafts[scope].mode}
              onChange={event=>edit(scope,"mode",event.target.value)}
              options={[
                { value: "", label: t.notSet },
                { value: "AUTOMATIC_WHEN_VALID", label: t.automatic },
                { value: "MANAGER_REVIEW", label: t.managerReviews },
              ]}
            />
            <label className="c-field">
              <span className="c-field__label">{t.askLabel}</span>
              <input
                disabled={!ready}
                className="c-in"
                name="submissionAdvanceMinutes"
                type="number"
                min="0"
                max="525600"
                step="1"
                value={drafts[scope].submissionAdvanceMinutes}
                onInput={event=>edit(scope,"submissionAdvanceMinutes",event.currentTarget.value)}

              />
              <span className="c-field__help">{t.askHelp}</span>
            </label>
            <label className="c-field">
              <span className="c-field__label">{t.finishLabel}</span>
              <PolicyCompletionInput
                disabled={!ready}
                className="c-in"
                name="completionAdvanceMinutes"
                type="number"
                min="0"
                max="525600"
                step="1"
                value={drafts[scope].completionAdvanceMinutes}
                onInput={event=>edit(scope,"completionAdvanceMinutes",event.currentTarget.value)}

              />
              {canEdit ? <PolicyOrderError /> : null}
              <span className="c-field__help">{t.finishHelp}</span>
            </label>
          </>
        );
        return (
          <section key={scope} className="c-rf-scope">
            <h2 className="c-rf-scope__t">{scope === "swap" ? t.trades : t.coverage}</h2>
            {canEdit ? (
              <PolicyForm
                scope={scope}
                revision={current?.revision ?? 0}
                initiallyIncomplete={!current?.mode || current.submissionAdvanceMinutes === null || current.completionAdvanceMinutes === null}
                action={saveShiftChangePolicyAction}
                saveLabel={t.save(scope)}
              >
                {content}
              </PolicyForm>
            ) : (
              <dl className="c-rf-facts">
                <div><dt>{t.approved}</dt>
                <dd>
                  {current?.mode === "AUTOMATIC_WHEN_VALID"
                    ? t.automatic
                    : current?.mode === "MANAGER_REVIEW"
                      ? t.managerReviews
                      : t.unknown}
                </dd></div>
                <div><dt>{t.askAtLeast}</dt>
                <dd>
                  {current?.submissionAdvanceMinutes == null
                    ? t.unknown
                    : t.minutesBefore(current.submissionAdvanceMinutes)}
                </dd></div>
                <div><dt>{t.finishAtLeast}</dt>
                <dd>
                  {current?.completionAdvanceMinutes == null
                    ? t.unknown
                    : t.minutesBefore(current.completionAdvanceMinutes)}
                </dd></div>
              </dl>
            )}
          </section>
        );
      })}
    </div>
  );
}
