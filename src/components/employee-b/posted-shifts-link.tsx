import Link from 'next/link';
import {firstReleasePathAvailable} from '@/lib/first-release';
import {coworkerOfferLinks} from '@/lib/employee-posted-shifts-navigation';
import {CaretRightIcon} from '@phosphor-icons/react/dist/ssr/CaretRight';
import {workCopy} from './work-copy';
import type {FormatLang} from './es-format';

export function PostedShiftsLink({weekStart, day, lang}: {weekStart?: string; day?: string; lang?: FormatLang}) {
  const href = weekStart ? coworkerOfferLinks(weekStart, day).postings : '/app/exchange/open-shifts';
  if (!firstReleasePathAvailable(href)) return null;
  return <p className="eb-cardfoot"><Link className="b-link" href={href}>{workCopy(lang).postedShifts}<CaretRightIcon size={16} weight="bold" aria-hidden="true"/></Link></p>;
}
