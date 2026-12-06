import {expect,it} from '@rstest/core';
import {externalSettingsCopy} from './external-settings-copy';
import {runsCopy} from './copy/runs';
it('describes sharing an already-issued document without requiring a payroll provider in either language',()=>{
 expect(externalSettingsCopy.en.scope).toContain('already-issued');
 expect(externalSettingsCopy.es.scope).toContain('ya emitidos');
 for(const lang of ['en','es'] as const){
  expect([externalSettingsCopy[lang].scope,externalSettingsCopy[lang].periodHelp,runsCopy[lang].issuedStatementsLine,runsCopy[lang].historicalReadOnly].join(' ')).not.toMatch(/provider|proveedor/i);
 }
 expect(Object.keys(externalSettingsCopy.es)).toEqual(Object.keys(externalSettingsCopy.en));
});
