import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,rs} from '@rstest/core';
rs.mock('../app/app/schedule/settings/actions',()=>({saveShiftChangePolicyAction:rs.fn()}));
import {ShiftChangePolicyFields} from './shift-change-policy-fields';
it('keeps policy inputs disabled until the client draft can capture edits, preserving explicit zero and unknown',()=>{
 const html=renderToStaticMarkup(createElement(ShiftChangePolicyFields,{canEdit:true,policy:{swap:{revision:1,mode:'MANAGER_REVIEW',submissionAdvanceMinutes:0,completionAdvanceMinutes:null},coverage:{revision:2,mode:null,submissionAdvanceMinutes:null,completionAdvanceMinutes:null}} as never}));
 expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(8);
 expect(html).toContain('name="submissionAdvanceMinutes"');
 expect(html).toContain('value="0"');
 expect(html).toContain('value=""');
});

import {PolicyCompletionInput} from './wave-b-forms';
it('keeps a completion field help description when there is no order error',()=>{
 const html=renderToStaticMarkup(createElement(PolicyCompletionInput,{name:'completionAdvanceMinutes','aria-describedby':'completion-help'}));
 expect(html).toContain('aria-describedby="completion-help"');
 expect(html).not.toContain('aria-invalid');
});
