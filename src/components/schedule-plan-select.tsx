'use client';

import {CaretDownIcon} from '@phosphor-icons/react';
import styles from './build-week.module.css';

type Option = {value:string;label:string};
type Props = {
  /** The surrounding CorpField labels this native select using its ID. */
  id:string; value:string; options:Option[]; onChange:(value:string)=>void; required?:boolean; disabled?:boolean;
  invalid?:boolean; describedBy?:string;
};

/** The native select keeps its keyboard and platform picker. The selected label can wrap on narrow screens. */
export function SchedulePlanSelect({id,value,options,onChange,required,disabled,invalid,describedBy}:Props) {
  return <span className={styles.select} data-disabled={disabled||undefined}>
    <select id={id} value={value} required={required} disabled={disabled} aria-invalid={invalid} aria-describedby={describedBy} autoComplete="off"
      onChange={event=>onChange(event.target.value)}>
      {options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <span aria-hidden="true" className={styles.selectLabel}>{options.find(option=>option.value===value)?.label}</span>
    <CaretDownIcon size={16} weight="bold" aria-hidden="true"/>
  </span>;
}
