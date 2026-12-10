import {CheckIcon} from '@phosphor-icons/react/dist/ssr/Check';
import {ListChecksIcon} from '@phosphor-icons/react/dist/ssr/ListChecks';
import {WarningCircleIcon} from '@phosphor-icons/react/dist/ssr/WarningCircle';
import {BChip} from '@/components/owner-b/b-kit';
import type {ChecklistState, Tone} from './checklists-model';

/** A checklist's progress: a 36px ring around the list glyph, green with a check when done. Decorative: the row says it. */
export function ChecklistRing({checked, total, done, late}: {checked: number; total: number; done: boolean; late: boolean}) {
  const r = 16, c = 2 * Math.PI * r, share = done ? 1 : total ? checked / total : 0;
  return <span className="ck-ring" data-done={done || undefined} data-late={late || undefined} aria-hidden="true">
    <svg viewBox="0 0 36 36" width="36" height="36">
      <circle cx="18" cy="18" r={r} className="ck-ring__track"/>
      <circle cx="18" cy="18" r={r} className="ck-ring__fill" strokeDasharray={c} strokeDashoffset={c * (1 - share)} transform="rotate(-90 18 18)"/>
    </svg>
    {done ? <CheckIcon weight="bold"/> : <ListChecksIcon weight="bold"/>}
  </span>;
}

/** The row's state: late is the one red chip; done is green; started and not started are quiet. */
export function StateChip({text, tone, state}: {text: string; tone: Tone; state: ChecklistState}) {
  if (state.kind === 'late') return <BChip tone="red" icon="stop">{text}</BChip>;
  if (state.kind === 'done') return <BChip tone="green" icon="check">{text}</BChip>;
  return <BChip tone={tone === 'teal' ? 'teal' : 'grey'}>{text}</BChip>;
}

/** A square check box, drawn; the control around it carries the role and state. */
export function CheckBox({checked, locked}: {checked: boolean; locked?: boolean}) {
  return <span className="ck-box" data-checked={checked || undefined} data-locked={locked || undefined} aria-hidden="true">{checked ? <CheckIcon weight="bold"/> : null}</span>;
}

/** One line of result or problem, under the thing it's about. */
export function ResultLine({tone, children, id}: {tone: 'green' | 'amber' | 'red'; children: string; id?: string}) {
  return <p className="ck-result" data-tone={tone} id={id} role={tone === 'red' ? 'alert' : 'status'}>
    {tone === 'green' ? <CheckIcon weight="bold" aria-hidden="true"/> : <WarningCircleIcon weight="fill" aria-hidden="true"/>}<span>{children}</span>
  </p>;
}
