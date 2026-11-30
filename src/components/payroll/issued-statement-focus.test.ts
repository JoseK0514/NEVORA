import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import {trackIssuedStatementFocus} from './issued-statement-focus';

class Element extends EventTarget {
  isConnected=true; disabled=false; parent:Element|null=null;
  contains(node:unknown):boolean{return node===this||(node instanceof Element&&node.parent===this);}
  matches(){return this.disabled;}
  focus(){doc.activeElement=this;}
  get ownerDocument(){return doc;}
}
let doc:EventTarget&{body:Element;activeElement:Element;visibilityState:string;defaultView:EventTarget};
let form:Element,button:Element,outside:Element;
beforeEach(()=>{
  const body=new Element();
  doc=Object.assign(new EventTarget(),{body,activeElement:body,visibilityState:'visible',defaultView:new EventTarget()});
  form=new Element();button=new Element();button.parent=form;outside=new Element();button.focus();
  rs.stubGlobal('HTMLElement',Element);rs.stubGlobal('Node',Element);
});
afterEach(()=>{rs.unstubAllGlobals();});
const start=()=>trackIssuedStatementFocus(form as unknown as HTMLFormElement);
function event(type:string,target:Element){const e=new Event(type);Object.defineProperty(e,'target',{value:target});doc.dispatchEvent(e);}

it('restores the keyboard submitter after disabling drops focus to body',()=>{
  const attempt=start();doc.activeElement=doc.body;attempt.restore();expect(doc.activeElement).toBe(button);
});
it('does not steal focus after the user moves to another control, even if it later blurs',()=>{
  const attempt=start();outside.focus();event('focusin',outside);doc.activeElement=doc.body;attempt.restore();expect(doc.activeElement).toBe(doc.body);
});
it('respects a pointer choice outside the submitter that leaves focus on body',()=>{
  const attempt=start();doc.activeElement=doc.body;event('pointerdown',outside);attempt.restore();expect(doc.activeElement).toBe(doc.body);
});
it('does not restore a cancelled actor/workspace attempt',()=>{
  const attempt=start();doc.activeElement=doc.body;attempt.cancel();attempt.restore();expect(doc.activeElement).toBe(doc.body);
});
it('does not focus a detached old form',()=>{
  const attempt=start();doc.activeElement=doc.body;form.isConnected=false;attempt.restore();expect(doc.activeElement).toBe(doc.body);
});
it('does not focus an interaction that is still disabled',()=>{
  const attempt=start();doc.activeElement=doc.body;button.disabled=true;attempt.restore();expect(doc.activeElement).toBe(doc.body);
});
it('does not restore after the browser window loses focus',()=>{
  const attempt=start();doc.activeElement=doc.body;doc.defaultView.dispatchEvent(new Event('blur'));attempt.restore();expect(doc.activeElement).toBe(doc.body);
});
it('does not acquire focus for a submit that started outside the form',()=>{
  outside.focus();const attempt=start();doc.activeElement=doc.body;attempt.restore();expect(doc.activeElement).toBe(doc.body);
});
