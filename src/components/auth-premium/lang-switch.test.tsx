import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from '@rstest/core';
import {LangSwitch} from './lang-switch';

it('does not offer enabled language actions before the client can handle a click',()=>{
  const html=renderToStaticMarkup(<LangSwitch lang="en" label="Language"/>);
  expect(html.match(/disabled=""/g)).toHaveLength(2);
  expect(html).toContain('aria-label="English"');
  expect(html).toContain('aria-label="Español"');
  expect(html).toContain('aria-pressed="true"');
});

/* The smooth switch (Jose, Dec 1, 2026): the words dip out and the server renders the new language in place, so typed
 * fields, scroll and focus stay. Source-level checks, as the rest of auth-premium's tests do for client behaviour. */
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {LANG_FADE_SELECTOR,LANG_MOTION,fadeWordsOut} from './lang-motion';
import {LANG_SWITCH_TIMEOUT_MS,createLangSwitch} from './lang-switch-logic';
import {AUTH_COPY} from '@/lib/auth-copy';
import {localizePasswordMessage,passwordRejectionMessage} from '@/lib/auth/password-requirements';

it('switches in place: stores, fades and refreshes together, and ignores repeat presses until the page arrives',()=>{
  const log:string[]=[];let fire:(()=>void)|null=null;
  const sw=createLangSwitch({store:l=>log.push('store:'+l),fadeOut:()=>log.push('out'),fadeIn:()=>log.push('in'),refresh:()=>log.push('refresh'),
    reload:l=>log.push('reload:'+l),online:()=>true,setTimer:(run,ms)=>{log.push('timer:'+ms);fire=run;return()=>{log.push('cancel');fire=null;};}});
  expect(sw.press('es','en')).toBe('switching');
  expect(log).toEqual(['store:es','out','refresh','timer:'+LANG_SWITCH_TIMEOUT_MS]);
  expect(sw.busy).toBe(true);
  expect(sw.press('en','en')).toBe('ignored');expect(sw.press('es','en')).toBe('ignored');
  expect(sw.shown('en')).toBe(false);                  // still the old language: nothing yet
  expect(sw.shown('es')).toBe(true);                   // the page arrived in Spanish
  expect(log.slice(4)).toEqual(['cancel','in']);
  expect(sw.busy).toBe(false);expect(fire).toBeNull();
  expect(sw.press('en','es')).toBe('switching');      // and back again
});

it('brings the words back when the refresh ends without the new language, or after the safety timeout',()=>{
  const log:string[]=[];let fire:(()=>void)|null=null;
  const deps={store(){},fadeOut(){},fadeIn:()=>log.push('in'),refresh:()=>{},reload(){},online:()=>true,setTimer:(run:()=>void)=>{fire=run;return()=>{fire=null;};}};
  const a=createLangSwitch(deps);a.press('es','en');a.refreshEnded('en');
  expect(log).toEqual(['in']);expect(a.busy).toBe(false);
  const b=createLangSwitch(deps);b.press('es','en');(fire as unknown as ()=>void)();
  expect(log).toEqual(['in','in']);expect(b.busy).toBe(false);
  const c=createLangSwitch(deps);c.press('es','en');c.dispose();
  expect(log).toEqual(['in','in','in']);
});

it('does nothing offline, reloads outside the app router, and never animates the same language',()=>{
  const log:string[]=[];
  const base={store:(l:string)=>log.push('store:'+l),fadeOut:()=>log.push('out'),fadeIn:()=>log.push('in'),reload:(l:string)=>log.push('reload:'+l),setTimer:()=>()=>{}};
  expect(createLangSwitch({...base,refresh:()=>log.push('refresh'),online:()=>false}).press('es','en')).toBe('offline');
  expect(log).toEqual([]);                             // the page stays as it is; Next would navigate to the offline page
  expect(createLangSwitch({...base,refresh:null,online:()=>true}).press('es','en')).toBe('reload');
  expect(log).toEqual(['reload:es']);
  expect(createLangSwitch({...base,refresh:()=>log.push('refresh'),online:()=>true}).press('en','en')).toBe('ignored');
  expect(log).toEqual(['reload:es']);
});

it('announces the new language once, in that language, from a status region that is always present',()=>{
  expect(AUTH_COPY.en.langNow).toBe('The page is in English.');expect(AUTH_COPY.es.langNow).toBe('La página está en español.');
  const html=renderToStaticMarkup(<LangSwitch lang="en" label="Language" quiet/>);
  expect(html).toMatch(/<span class="q-sr" role="status" aria-live="polite" lang="en"><\/span>/);
});

it('keeps a typed error in the page language after a switch',()=>{
  expect(localizePasswordMessage('es',passwordRejectionMessage('en','too_short'))).toBe(passwordRejectionMessage('es','too_short'));
  expect(localizePasswordMessage('en','Passwords do not match.')).toBe('Passwords do not match.');
  const validation=readFileSync(join(__dirname,'auth-validation.tsx'),'utf8');
  expect(validation).toMatch(/attributeFilter: \["data-msg-required", "data-msg-invalid"\]/);
  expect(validation).toContain('reword.disconnect()');
});

it('dips the words but never the language switch, the wordmark or the panel, on the token timings',()=>{
  expect(LANG_MOTION).toEqual({exit:0.15,enter:0.3});
  expect(LANG_FADE_SELECTOR).toContain(':not(.q-auth__brandmark)');
  expect(LANG_FADE_SELECTOR).toContain(':not(:has(.q-auth__lang, .ap-lang))');
  expect(LANG_FADE_SELECTOR).not.toMatch(/\.q-auth__brand(,|$)/);
});

it('resolves at once with nothing to fade, so a page without the shell still switches',async()=>{
  await expect(fadeWordsOut()).resolves.toBeUndefined();
});
