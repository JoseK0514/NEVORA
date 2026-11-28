import * as actualReact from 'react' with {rstest:'importActual'};
import {afterEach, expect, it, rs} from '@rstest/core';
const host=rs.hoisted(()=>({portal:rs.fn(()=>null)}));
rs.mock('react',()=>({...actualReact,
  useState:(initial:unknown)=>[initial,()=>{}],
  useRef:(initial:unknown)=>({current:initial}),
  useMemo:(read:()=>unknown)=>read(),
  useEffect:()=>{},
  useSyncExternalStore:(_subscribe:unknown,read:()=>unknown)=>read(),
}));
rs.mock('react-dom',()=>({createPortal:host.portal}));
rs.mock('next/navigation',()=>({useRouter:()=>({push:()=>{}}),usePathname:()=>'/app',useSearchParams:()=>new URLSearchParams()}));
rs.mock('@/lib/i18n/portal-lang',()=>({usePortalLang:()=> 'es'}));
import {CommandFinder} from './command-finder';
afterEach(()=>{rs.unstubAllGlobals();host.portal.mockClear();});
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
