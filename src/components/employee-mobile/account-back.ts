'use client';

import {createContext, useContext} from 'react';

type Back = {href: string; label: string};

/** The account page's phone, desktop and native headers share its validated return link. */
export const EmployeeAccountBack = createContext<Back | null>(null);
export function useAccountBack(fallback: Back) {
  return useContext(EmployeeAccountBack) ?? fallback;
}
