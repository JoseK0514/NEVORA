import {expect,it} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {MODULE_OFF_COPY} from './module-off-copy';
import {ModuleOff} from './module-off';

it('pairs every module availability message in both languages',()=>{
 expect(Object.keys(MODULE_OFF_COPY.es).sort()).toEqual(Object.keys(MODULE_OFF_COPY.en).sort());
});

it('localizes the Updates availability screen without changing access or component classes',()=>{
 const english=renderToStaticMarkup(<ModuleOff module="updates" owner held/>);
 const spanish=renderToStaticMarkup(<ModuleOff module="updates" owner held lang="es"/>);
 expect(english).toContain('Company updates are coming in a later release');
 expect(spanish).toContain('Avisos de la empresa: próximamente');
 for(const markup of [english,spanish]){
  // Wave 3 (finding 27): the Direction B state screen (band, then one white card) for every role.
  expect(markup).toContain('cm-module-off');expect(markup).toContain('class="b-hero"');expect(markup).toContain('id="module-off-title"');
  expect((markup.match(/href="\/app"/g)??[]).length).toBe(1);
  expect(markup).toContain('data-module-off="updates"');
  expect(markup).toContain('href="/app"');
  expect(markup).not.toContain('/app/settings/features');
 }
 const manager=renderToStaticMarkup(<ModuleOff module="updates" owner={false} lang="es"/>);
 expect(manager).toContain('Tu empresa no usa avisos de la empresa en NEVORA ahora.');
 expect(manager).toContain('Pregúntale a tu gerente');
 expect(renderToStaticMarkup(<ModuleOff module="updates" workspaceName="Example" owner lang="es"/>))
  .toContain('href="/app/settings/features"');
});

it('keeps the switched-off sentences and offers the Owner one filled button and everyone one way Home',()=>{
 const employee=renderToStaticMarkup(<ModuleOff module="payStatements" owner={false} workspaceName="Luna"/>);
 expect(employee).toContain('<h1 id="module-off-title"');expect(employee).toContain('Pay tools are off');
 expect(employee).toContain('Luna doesn’t use pay tools in NEVORA right now. Nothing has been deleted.');
 expect(employee).toContain('Ask your owner if you need access.');expect(employee).toContain('Back to Home ›');
 expect(employee).not.toContain('/app/settings/features');expect(employee).not.toContain('b-btn--teal');
 const owner=renderToStaticMarkup(<ModuleOff module="payStatements" owner workspaceName="Luna"/>);
 expect(owner).toContain('href="/app/settings/features#module-payStatements"');expect(owner).toContain('Turn it on in Settings');
 expect(owner).not.toContain('Ask your owner');expect((owner.match(/href="\/app"/g)??[]).length).toBe(1);
 const spanish=renderToStaticMarkup(<ModuleOff module="timeOff" owner={false} lang="es"/>);
 expect(spanish).toContain('lang="es"');expect(spanish).toContain('Función desactivada: Días libres');expect(spanish).toContain('Volver a Inicio ›');
});
