import {expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {EmployeePasskeyView} from './passkeys';
import type {PasskeyState} from '../../lib/passkeys/management';
const noop=()=>{},key={id:'11111111-1111-4111-8111-111111111111',name:'My phone',createdAt:'2026-10-27T12:00:00.000Z',lastUsedAt:null};
const state:PasskeyState={phase:'ready',passkeys:[key],busy:null,notice:'',needsRefresh:false};
const render=(next:Partial<PasskeyState>={},supported=true,confirm=false)=>renderToStaticMarkup(<EmployeePasskeyView mobile state={{...state,...next}} supported={supported} confirm={confirm?key:null} onAdd={noop} onRefresh={noop} onRemove={noop} onReview={noop} onKeep={noop} onCancel={noop}/>);
it('shows only saved own metadata with honest native setup instructions',()=>{
 const html=render();expect(html).toContain('Saved passkeys');expect(html).toContain('My phone');expect(html).toContain('Not used yet');expect(html).toContain('NEVORA does not receive your biometric data');expect(render({passkeys:[]})).toContain('device’s screen lock');expect(render({passkeys:[]})).toContain('None yet');expect(html).not.toContain('Set up Face ID');expect(html).not.toContain('Rename');
});
it('keeps saved-key removal available when this browser cannot create credentials',()=>{
 const html=render({},false);expect(html).toContain('Remove My phone');expect(html).not.toContain('>Add a passkey<');expect(html).toContain('still manage your saved passkeys');
});
it.each(['loading','paused','unavailable','denied','disabled','ended'] as const)('never renders private metadata or removal review while %s',phase=>{
 const html=render({phase},true,true);expect(html).not.toContain('My phone');expect(html).not.toContain('>Add a passkey<');
});
it('fills the disabled Passkeys page with a status and no credential actions',()=>{
 const html=render({phase:'disabled'});
 expect(html).toContain('data-passkey-state="disabled"');
 expect(html).toContain('Passkeys aren’t available here');
 expect(html).toContain('You can still sign in with your password.');
 expect(html).not.toContain('Add a passkey');
});
it('separates current uncertainty from saved facts and never offers blind mutation retry',()=>{
 const html=render({phase:'unavailable',passkeys:null,needsRefresh:true,notice:'We could not confirm the result.'});expect(html).toContain('Refresh passkeys');expect(html).not.toContain('Try setup again');
});
it('states last-key consequences before explicit removal and preserves the safe Keep choice',()=>{
 const html=render({},true,true);expect(html).toContain('last saved passkey');expect(html).toContain('Keep passkey');expect(html).toContain('Remove passkey');expect(html).toContain('does not delete it from your device');
});
it('draws the same corporate card on a computer, with one primary Add a passkey and a red Remove',()=>{
 const html=renderToStaticMarkup(<EmployeePasskeyView mobile={false} state={state} supported confirm={null} onAdd={noop} onRefresh={noop} onRemove={noop} onReview={noop} onKeep={noop} onCancel={noop}/>);
 expect(html).not.toContain('<dialog');expect(html).toContain('Saved passkeys');expect(html).toContain(' · Not used yet');expect(html).toContain('>Add a passkey<');expect(html.match(/class="c-btn c-btn--full"/g)).toHaveLength(1);expect(html).toContain('em-account-textbtn--danger');
});
rs.unstubAllGlobals();
it('says "None yet" with one line when no passkey is saved, and the unsupported line is a note (Profile E2E)',()=>{
 const html=render({passkeys:[]});
 expect(html).toMatch(/<p class="em-passkeys-empty"><b>None yet<\/b>Sign in with your device’s screen lock instead of typing your password\.<\/p>/);
 expect(html).not.toContain('Your password still works.');
 expect(render({passkeys:[]},false)).toMatch(/class="b-callout" data-tone="teal"[^]*can’t create a passkey/);
});
it('keeps the empty live region in the page so added and removed are announced',()=>{
 expect(render()).toMatch(/<p class="em-passkeys-feedback c-note" role="status" aria-live="polite" tabindex="-1"><\/p>/);
});
it('keeps busy Add and Remove focusable: aria-disabled and aria-busy, never disabled',()=>{
 const adding=renderToStaticMarkup(<EmployeePasskeyView mobile state={{...state,passkeys:[],busy:'device'}} supported confirm={null} onAdd={noop} onRefresh={noop} onRemove={noop} onReview={noop} onKeep={noop} onCancel={noop}/>);
 expect(adding).toMatch(/class="c-btn c-btn--full" aria-disabled="true" aria-busy="true"/);
 const removing=render({busy:'removing'},true,true);
 expect(removing).toMatch(/class="c-btn c-btn--danger" aria-disabled="true" aria-busy="true"/);
 expect(removing).toMatch(/aria-label="Remove My phone" aria-disabled="true"/);
 expect(removing).not.toMatch(/<button[^>]* disabled=""/);
});
