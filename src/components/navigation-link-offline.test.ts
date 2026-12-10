import {expect,it} from '@rstest/core';
import {readFileSync} from 'node:fs';
import {opensAnotherPage} from './navigation-link';

// Offline clicks (gap picks section 9, Dec 8, 2026): offline, a link that would open another page of NEVORA stays on the
// page and the shell says why, instead of the browser's offline page taking over the tab.
const here='https://nevora.test/app/schedule?week=2026-12-07';
const link=(href:string,{target='',download=false}:{target?:string;download?:boolean}={})=>({href,target,hasAttribute:(name:string)=>name==='download'&&download});

it('holds a link to another page of NEVORA: the sidebar, a tab, a row, a page outside /app on the same site', () => {
 expect(opensAnotherPage(link('https://nevora.test/app/team'),here)).toBe(true);
 expect(opensAnotherPage(link('/app'),here)).toBe(true);
 expect(opensAnotherPage(link('/app/schedule?week=2026-12-14'),here)).toBe(true);
 expect(opensAnotherPage(link('/privacy'),here)).toBe(true);
 expect(opensAnotherPage(link('/app/team',{target:'_self'}),here)).toBe(true);
});

it('leaves this page, a hash on it, a new tab, a download and another site to the browser', () => {
 expect(opensAnotherPage(link('/app/schedule?week=2026-12-07'),here)).toBe(false);
 expect(opensAnotherPage(link('/app/schedule?week=2026-12-07#tuesday'),here)).toBe(false);
 expect(opensAnotherPage(link('/app/team',{target:'_blank'}),here)).toBe(false);
 expect(opensAnotherPage(link('/app/reports/export.csv',{download:true}),here)).toBe(false);
 expect(opensAnotherPage(link('https://help.example.test/nevora'),here)).toBe(false);
 expect(opensAnotherPage(link('mailto:owner@example.test'),here)).toBe(false);
});

it('the shell holds offline link presses before the link handles them, and the finder holds its choice too', () => {
 const shell=readFileSync('src/components/app-shell.tsx','utf8');
 expect(shell).toMatch(/document\.addEventListener\("click", holdOfflineLinks, true\)/);
 expect(shell).toMatch(/document\.removeEventListener\("click", holdOfflineLinks, true\)/);
 // Only while offline: the listener sits in the effect that returns early online.
 expect(shell).toMatch(/if \(online\) return;\s*document\.addEventListener\("click", holdOfflineLinks, true\)/);
 const finder=readFileSync('src/components/command-finder.tsx','utf8');
 expect(finder).toMatch(/navigator\.onLine === false\) \{ window\.dispatchEvent\(new CustomEvent\(OFFLINE_LINK_EVENT\)\); return; \}\s*\/\/ A form with edits/);
});
