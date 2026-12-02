// Release sweep (Nov 23, 2026): a location Manager's Team rows open the person's page (G17, 4745f4f2).
import {createElement, type ComponentProps} from 'react';
import {expect, it, rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
rs.mock('next/link', () => ({default: ({children, ...props}: ComponentProps<'a'>) => createElement('a', props, children), useLinkStatus: () => ({pending: false})}));
rs.mock('next/navigation', () => ({usePathname: () => '/app/employees', useRouter: () => ({push: () => {}, replace: () => {}, refresh: () => {}}), useSearchParams: () => new URLSearchParams()}));
import {ScopedTeam} from './scoped-team';

it("links each of a location Manager's Team rows to the person's page", () => {
  const html = renderToStaticMarkup(<ScopedTeam query="" showAll={false} data={{
    mode: 'LOCATIONS',
    locations: [{id: 'loc-2', name: 'Fictional West Office', shortName: 'West Office', active: true}],
    employees: [
      {id: 'QA-ANA', firstName: 'Ana', lastName: 'Colon', role: 'EMPLOYEE', locationIds: ['loc-2']},
      {id: 'QA LUIS', firstName: 'Luis', lastName: 'Torres', role: 'LEAD', locationIds: ['loc-2']},
    ],
  }}/>);
  expect(html).toContain('href="/app/employees/QA-ANA"');
  expect(html).toContain('href="/app/employees/QA%20LUIS"');
  // Both layouts (TeamB on phones, the People card from tablets up) carry the link.
  expect(html.match(/href="\/app\/employees\/QA-ANA"/g)?.length).toBeGreaterThanOrEqual(2);
});

// Wave 2 (Dec 2, 2026): changing the place or asking for the whole list keeps the search; Clear search drops only it.
const places = [{id: 'loc-1', name: 'Fictional East Office', shortName: 'East Office', active: true}, {id: 'loc-2', name: 'Fictional West Office', shortName: 'West Office', active: true}];
it('keeps the search on the location menu and drops it only on Clear search', () => {
  const html = renderToStaticMarkup(<ScopedTeam query="zz" locationId="loc-1" showAll={false} data={{mode: 'LOCATIONS', locations: places,
    employees: [{id: 'QA-ANA', firstName: 'Ana', lastName: 'Colon', role: 'EMPLOYEE', locationIds: ['loc-1', 'loc-2']}]}}/>);
  // Both menus (phone band and desktop title) carry every place with the search.
  expect(html.match(/href="\/app\/employees\?q=zz"/g)).toHaveLength(2);
  expect(html.match(/href="\/app\/employees\?location=loc-1&amp;q=zz"/g)).toHaveLength(2);
  expect(html.match(/href="\/app\/employees\?location=loc-2&amp;q=zz"/g)).toHaveLength(2);
  // Nobody matches "zz": Clear search keeps the place and drops the search.
  expect(html).toMatch(/<a href="\/app\/employees\?location=loc-1" class="c-btn[^"]*">Clear search<\/a>/);
  // Without a search the menu links are the plain place addresses, as before.
  const plain = renderToStaticMarkup(<ScopedTeam query="" showAll={false} data={{mode: 'LOCATIONS', locations: places, employees: []}}/>);
  expect(plain).toContain('href="/app/employees"');
  expect(plain).toContain('href="/app/employees?location=loc-2"');
  expect(plain).not.toContain('q=');
});

it('keeps the search and the place on See all', () => {
  const employees = Array.from({length: 14}, (_, index) => ({id: `QA-${index}`, firstName: `Ana${index}`, lastName: 'Colon', role: 'EMPLOYEE' as const, locationIds: ['loc-1']}));
  const html = renderToStaticMarkup(<ScopedTeam query="" locationId="loc-1" showAll={false} data={{mode: 'LOCATIONS', locations: places, employees}}/>);
  expect(html).toContain('href="/app/employees?location=loc-1&amp;all=1"');
});
