import {readFileSync} from 'node:fs';
import {expect,it} from '@rstest/core';

it('lets the scheduling rules save label wrap within its available width at enlarged text sizes',()=>{
 const css=readFileSync('src/app/app/schedule/schedule-tools.css','utf8');
 const rule=css.match(/\.c-rules \.c-rf-savebar > \.c-btn\s*\{([^}]+)\}/)?.[1]??'';
 expect(rule).toMatch(/max-inline-size:\s*100%/);
 expect(rule).toMatch(/white-space:\s*normal\s*!important/);
 expect(rule).toMatch(/overflow-wrap:\s*anywhere/);
});
