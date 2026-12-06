import Link from 'next/link';
import {CaretDownIcon, MapPinIcon} from '@phosphor-icons/react/ssr';
import {ActionMenu} from '@/components/action-menu';
import type {DirectoryFilters} from '@/lib/employee-directory';
import type {Location} from '@/lib/domain';

/** All removes only the location constraint from the already-authorized directory. */
export function directoryLocationHref(filters: DirectoryFilters, location: string) {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.role) params.set('role', filters.role);
  if (location) params.set('location', location);
  const query = params.toString();
  return `/app/employees${query ? `?${query}` : ''}`;
}

export function DirectoryLocationFilter({locations, filters, lang, phone = false}: {
  locations: readonly Location[]; filters: DirectoryFilters; lang: 'en' | 'es'; phone?: boolean;
}) {
  if (!locations.length) return null;
  const label = lang === 'es' ? 'Localidad' : 'Location';
  const all = lang === 'es' ? 'Todas las localidades' : 'All locations';
  const selected = locations.find(location => location.id === filters.location);
  const name = selected ? selected.shortName || selected.name : all;
  return <ActionMenu id={phone ? 'b-directory-location-menu' : 'directory-location-menu'} label={label} title={label}
    ariaLabel={`${label}: ${name}`} triggerClassName={phone ? 'b-btn b-btn--glass' : 'c-select-btn c-team-loc'}
    triggerContent={<><MapPinIcon size={15} weight="bold" aria-hidden="true"/>{name}<CaretDownIcon size={13} weight="bold" aria-hidden="true"/></>}>
    <Link className="nevora-action-menu-item" href={directoryLocationHref(filters, '')} aria-current={selected ? undefined : 'page'}><strong>{all}</strong></Link>
    {locations.map(location => <Link key={location.id} className="nevora-action-menu-item" href={directoryLocationHref(filters, location.id)} aria-current={selected?.id === location.id ? 'page' : undefined}>
      <strong>{location.shortName || location.name}{location.active ? '' : lang === 'es' ? ' · Inactiva' : ' · Inactive'}</strong>
    </Link>)}
  </ActionMenu>;
}
