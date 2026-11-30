import * as actualReact from 'react' with {rstest:'importActual'};
import {afterEach, expect, it, rs} from '@rstest/core';
const host=rs.hoisted(()=>({portal:rs.fn(()=>null),lang:'es'}));
rs.mock('react',()=>({...actualReact,
  useId:()=> 'finder-test',
  useState:(initial:unknown)=>[initial,()=>{}],
  useRef:(initial:unknown)=>({current:initial}),
  useMemo:(read:()=>unknown)=>read(),
  useEffect:()=>{},
  useSyncExternalStore:(_subscribe:unknown,read:()=>unknown)=>read(),
}));
rs.mock('react-dom',()=>({createPortal:host.portal}));
rs.mock('next/navigation',()=>({useRouter:()=>({push:()=>{}}),usePathname:()=>'/app',useSearchParams:()=>new URLSearchParams()}));
rs.mock('@/lib/i18n/portal-lang',()=>({usePortalLang:()=> host.lang}));
import {CommandFinder} from './command-finder';
afterEach(()=>{rs.unstubAllGlobals();host.portal.mockClear();host.lang='es';});
it('hosts the finder modal outside a hidden header while keeping it in the styled application shell',()=>{
  const shell={nodeName:'DIV',className:'app-shell'},select=rs.fn((selector:string)=>selector==='.app-shell'?shell:null);
  rs.stubGlobal('document',{querySelector:select});
  CommandFinder({role:'OWNER'});
  expect(host.portal).toHaveBeenCalledOnce();
  const [dialog,container]=host.portal.mock.calls[0] as unknown as [{type:string;props:{className:string;'aria-label':string}},unknown];
  expect(container).toBe(shell);
  expect(dialog.type).toBe('dialog');
  expect(dialog.props.className).toBe('command-finder');
  expect(dialog.props['aria-label']).toBe('Buscar una página, persona o localidad');
});

for(const [lang,label] of [['en','Search'],['es','Buscar']])it(`includes the visible ${lang} search label and device shortcut in the accessible name`,()=>{
  host.lang=lang;rs.stubGlobal('document',{querySelector:()=>null});
  const button=CommandFinder({role:'OWNER'}).props.children[0];
  const children=actualReact.Children.toArray(button.props.children) as {type:string;props:{id?:string;children?:unknown;'aria-hidden'?:boolean}}[];
  const visibleLabel=children.find(child=>child.type==='span')!,shortcut=children.find(child=>child.type==='kbd')!;
  expect(visibleLabel.props.children).toBe(label);
  const names=String(button.props['aria-labelledby']??'').split(' ');
  expect(names).toContain(visibleLabel.props.id);
  expect(names).toContain(shortcut.props.id);
  expect(shortcut.props['aria-hidden']).not.toBe(true);
  expect(button.props['aria-label']).toBeUndefined();
  expect(button.props['aria-keyshortcuts']).toBe('Meta+K Control+K');
  expect(button.props['aria-haspopup']).toBe('dialog');
});
