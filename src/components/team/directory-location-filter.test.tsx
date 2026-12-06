import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, rs} from '@rstest/core';
import {DirectoryLocationFilter, directoryLocationHref} from './directory-location-filter';
import {filterDirectoryEmployees, readDirectoryFilters, type DirectoryFilters} from '@/lib/employee-directory';
import type {Employee, Location} from '@/lib/domain';
rs.mock('next/navigation', () => ({usePathname: () => '/app/employees', useSearchParams: () => new URLSearchParams()}));
const locations: Location[] = ['Condado', 'Isla Verde', 'Retired'].map((name, index) => ({id: `loc-${index}`, workspaceId: 'fixture', clockerKey: `key-${index}`, name, shortName: name, active: index < 2}));
const filters: DirectoryFilters = {query: 'Rivera', status: 'active', role: 'EMPLOYEE', location: 'loc-0'};
it('All removes only location; each option keeps search, role and status', () => {
  expect(directoryLocationHref(filters, '')).toBe('/app/employees?q=Rivera&status=active&role=EMPLOYEE');
  expect(directoryLocationHref(filters, 'loc-1')).toBe('/app/employees?q=Rivera&status=active&role=EMPLOYEE&location=loc-1');
  expect(directoryLocationHref({...filters, query: '', status: 'all', role: ''}, '')).toBe('/app/employees');
});
it('offers All and every authorized active or retained location in both languages and layouts', () => {
  for (const lang of ['en', 'es'] as const) for (const phone of [false, true]) {
    const html = renderToStaticMarkup(<DirectoryLocationFilter locations={locations} filters={filters} lang={lang} phone={phone}/>);
    expect(html).toContain(lang === 'es' ? 'Todas las localidades' : 'All locations');
    for (const location of locations) expect(html).toContain(`location=${location.id}`);
    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*><strong>Condado<\/strong>/);
    expect(html).not.toContain('Choose a location');
  }
});
it('All restores people from every authorized location while retaining the other filters', () => {
  const people: Employee[] = locations.map(location => ({id: location.id, firstName: 'Ana', lastName: 'Rivera', phone: '', role: 'EMPLOYEE', active: true, primaryLocationId: location.id, eligibleLocationIds: [location.id], positionIds: []}));
  const select = (location: string) => {
    const params = Object.fromEntries(new URL(directoryLocationHref(filters, location), 'http://fixture').searchParams);
    return filterDirectoryEmployees(people, readDirectoryFilters(params, locations)).map(person => person.id);
  };
  expect(select('loc-0')).toEqual(['loc-0']);
  expect(select('')).toEqual(['loc-0', 'loc-1', 'loc-2']);
});
