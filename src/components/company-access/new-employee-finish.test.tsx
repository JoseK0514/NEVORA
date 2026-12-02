// Wave 2 (Jose, Dec 2, 2026; review finding 15): Add employee's finish lists what is left (Send invitation, Set Clocker
// PIN, Add a shift), and the Employee ID is suggested only when every existing ID is a number.
import {createElement, type ComponentProps} from 'react';
import {expect, it, rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
rs.mock('next/link', () => ({default: ({children, prefetch: _p, ...props}: ComponentProps<'a'> & {prefetch?: boolean}) => createElement('a', props, children)}));
import {EmployeeSavedBlock, type EmployeeSavedReceipt} from './employee-access-form';
import {NewEmployeeForm, newEmployeeNextSteps} from './new-employee-form';
import {suggestNextEmployeeId} from './next-employee-id';

it('suggests the next Employee ID only when every existing ID is a number', () => {
  expect(suggestNextEmployeeId(['7', '12', '9'])).toBe('13');
  expect(suggestNextEmployeeId([' 10482 '])).toBe('10483');
  // Zero-padded IDs keep their width, and a number that outgrows it gets longer.
  expect(suggestNextEmployeeId(['0042', '0007'])).toBe('0043');
  expect(suggestNextEmployeeId(['0999'])).toBe('1000');
  expect(suggestNextEmployeeId(['9999'])).toBe('10000');
  // One ID with letters, or none at all, leaves the field blank.
  expect(suggestNextEmployeeId(['12', 'DM-01'])).toBeUndefined();
  expect(suggestNextEmployeeId(['OWNER-1'])).toBeUndefined();
  expect(suggestNextEmployeeId([])).toBeUndefined();
  expect(suggestNextEmployeeId(['1.5'])).toBeUndefined();
  expect(suggestNextEmployeeId(['9007199254740991'])).toBeUndefined();
});

it('lists the steps each person can take: an Owner invites and sets the PIN, anyone adds a shift', () => {
  const owner = newEmployeeNextSteps({employeeId: '10483', actorRole: 'OWNER', role: 'EMPLOYEE', hasEmail: true, locationId: 'loc-1', lang: 'en'});
  expect(owner.map(step => [step.title, step.detail, step.href])).toEqual([
    ['Send invitation', 'So they can sign in to NEVORA', '/app/employees/10483?view=access#invitation-10483'],
    ['Set Clocker PIN', 'So they can clock in on the tablet', '/app/employees/10483/clocker-pin'],
    ['Add a shift', 'So they show up on the schedule', '/app/schedule/new?employeeId=10483&locationId=loc-1'],
  ]);
  // No email: there is nothing to send an invitation to.
  expect(newEmployeeNextSteps({employeeId: '7', actorRole: 'OWNER', role: 'EMPLOYEE', hasEmail: false, lang: 'en'}).map(step => step.title)).toEqual(['Set Clocker PIN', 'Add a shift']);
  // An Owner's Clocker PIN isn't set from their profile.
  expect(newEmployeeNextSteps({employeeId: '7', actorRole: 'OWNER', role: 'OWNER', hasEmail: true, lang: 'en'}).map(step => step.title)).toEqual(['Send invitation', 'Add a shift']);
  // A Manager adds people but doesn't invite them or set PINs.
  expect(newEmployeeNextSteps({employeeId: 'QA 1', actorRole: 'MANAGER', role: 'EMPLOYEE', hasEmail: true, lang: 'en'}).map(step => step.href)).toEqual(['/app/schedule/new?employeeId=QA+1']);
  expect(newEmployeeNextSteps({employeeId: '7', actorRole: 'OWNER', role: 'LEAD', hasEmail: true, lang: 'es'}).map(step => [step.title, step.detail])).toEqual([
    ['Enviar invitación', 'Para que pueda iniciar sesión en NEVORA'],
    ['Crear PIN de Clocker', 'Para que pueda ponchar en la tableta'],
    ['Añadir un turno', 'Para que aparezca en el horario'],
  ]);
});

const receipt: EmployeeSavedReceipt = {operationId: 'op', employeeId: '10483', updatedAt: '2026-12-02T12:00:00Z', role: 'EMPLOYEE', active: true, roleGeneration: 'g', scopeRevision: 0, scopeState: 'UNASSIGNED', scope: null};

it('draws the steps as rows, with Open profile and Add another as quiet links and no filled button', () => {
  const html = renderToStaticMarkup(<EmployeeSavedBlock id="new-employee-form" names={{first: 'Ana', last: 'Colon'}} receipt={receipt} done={{finish: true, title: ({first}) => `${first} added`, line: 'Next, get them ready to work.',
    next: saved => ({href: `/app/employees/${saved.employeeId}`, label: 'Open profile'}), quiet: {href: '/app/employees/new', label: 'Add another'},
    steps: {label: 'Next steps', list: saved => newEmployeeNextSteps({employeeId: saved.employeeId, actorRole: 'OWNER', role: 'EMPLOYEE', hasEmail: true, lang: 'en'})}}}/>);
  expect(html).toMatch(/<ul class="c-rows [^"]*nextSteps[^"]*" aria-label="Next steps">/);
  expect(html.match(/<li><a class="c-row" href="[^"]+">/g)).toHaveLength(3);
  expect(html).toContain('<span class="c-row__title c-row__title--b">Set Clocker PIN</span>');
  expect(html).toContain('<a class="b-done__quiet" href="/app/employees/10483">Open profile</a>');
  expect(html).toContain('<a class="b-done__quiet" href="/app/employees/new">Add another</a>');
  expect(html).not.toContain('b-btn--teal');
  // Without steps the finish is as before: the one filled button and the quiet link.
  const before = renderToStaticMarkup(<EmployeeSavedBlock names={{first: 'Ana', last: ''}} receipt={receipt} done={{finish: true, title: () => 'Ana added', line: 'x',
    next: () => ({href: '/app/employees/10483', label: 'Open profile'}), quiet: {href: '/app/employees/new', label: 'Add another'}}}/>);
  expect(before).not.toContain('c-rows');
  expect(before).toMatch(/<a[^>]*href="\/app\/employees\/10483"[^>]*class="b-btn|class="b-btn[^"]*"[^>]*href="\/app\/employees\/10483"/);
});

it('fills in a suggested Employee ID, editable, and says where it came from', () => {
  const form = (suggestedId?: string) => renderToStaticMarkup(<NewEmployeeForm actorRole="OWNER" locations={[]} positions={[]} action={async () => null} suggestedId={suggestedId} lang="en"/>);
  const suggested = form('10483');
  expect(suggested).toMatch(/<input id="new-id"[^>]* name="id" value="10483"/);
  expect(suggested).toContain('The next number after your other Employee IDs. You can’t change it later.');
  const blank = form();
  expect(blank).not.toMatch(/<input id="new-id"[^>]* value=/);
  expect(blank).toContain('You can’t change this later.');
});
