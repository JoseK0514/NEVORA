import Link from 'next/link';
import {CaretRightIcon} from '@phosphor-icons/react/dist/ssr/CaretRight';
import {workCopy} from './work-copy';
import type {FormatLang} from './es-format';

export function PostedShiftsLink({weekStart, lang}: {weekStart?: string; lang?: FormatLang}) {
  const href = weekStart ? `/app/exchange/open-shifts?week=${weekStart}` : '/app/exchange/open-shifts';
  return <p className="eb-cardfoot"><Link className="b-link" href={href}>{workCopy(lang).postedShifts}<CaretRightIcon size={16} weight="bold" aria-hidden="true"/></Link></p>;
}
