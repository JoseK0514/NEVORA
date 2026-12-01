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

// WCAG 2.5.3 (axe 4.14 label-content-name-mismatch): axe reads the trigger's on-screen text by joining its text nodes with
// no separator, splits both texts into words at anything that is not a letter or digit, and needs the visible words to
// appear in the name. Without a space between the label and the hint the visible text read "SearchCtrl K" ("searchctrl",
// "k"), which is not in "Search Ctrl K" ("search", "ctrl", "k"). The hint is filled on the device: ⌘K on Apple, Ctrl K on
// other fine pointers, nothing on touch.
type Node={type?:unknown;props?:{id?:string;children?:actualReact.ReactNode}};
const words=(text:string)=>text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).filter(Boolean);
const startsWith=(name:string[],visible:string[])=>visible.every((word,index)=>name[index]===word);
it('the words in a text joined without a space are not in the spoken name (the failure this guards against)',()=>{
  expect(startsWith(words('Search Ctrl K'),words('Search'+'Ctrl K'))).toBe(false);
});
for(const [lang,label] of [['en','Search'],['es','Buscar']])for(const hint of ['Ctrl K','⌘K',''])it(`the ${lang} trigger's visible text starts its accessible name with the hint "${hint}"`,()=>{
  host.lang=lang;rs.stubGlobal('document',{querySelector:()=>null});
  const button=CommandFinder({role:'OWNER'}).props.children[0] as Node&{props:{'aria-labelledby':string;children:actualReact.ReactNode}};
  const children=actualReact.Children.toArray(button.props.children) as Node[];
  const shortcutId=(children.find(child=>child.type==='kbd') as Node).props!.id;
  // The text each child puts on screen, as the browser lays it out once the effect has filled the hint.
  const text=(child:Node|string|number):string=>typeof child==='string'||typeof child==='number'?String(child)
    :child.type==='kbd'?hint:typeof child.type==='string'?(actualReact.Children.toArray(child.props?.children) as Node[]).map(text).join(''):'';
  const byId=new Map(children.filter(child=>typeof child==='object'&&child.props?.id).map(child=>[child.props!.id,text(child)]));
  const visible=children.map(text).join('');
  const name=button.props['aria-labelledby'].split(' ').map(id=>(byId.get(id)??'').trim()).filter(Boolean).join(' ');
  expect(byId.get(shortcutId)).toBe(hint);
  expect(name).toBe(hint?`${label} ${hint}`:label);
  expect(words(visible)).toEqual(words(name));
  expect(startsWith(words(name),words(label))).toBe(true);
});
