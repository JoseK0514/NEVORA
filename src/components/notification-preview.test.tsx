import {createElement, type ComponentProps} from 'react';
import {expect, it, rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {NotificationPreviewItems, latestNotifications} from './notification-preview';
import {PortalLangProvider} from '@/lib/i18n/portal-lang';
import type {EmployeeNotifications} from '@/lib/employee-view';
const clickedLinks = rs.hoisted(() => new Map<string, () => void>());
rs.mock('./navigation-link', () => ({NavigationLink: ({href, onClick, prefetch: _prefetch, ...props}: ComponentProps<'a'> & {prefetch?: boolean}) => {
  if(href && onClick) clickedLinks.set(href, onClick as () => void);
  return createElement('a', {href, ...props});
}}));
const items = [1, 5, 2, 4, 3].map(n => ({id: `test-${n}`, label: 'Schedule update', at: `2026-11-2${n}T12:00:00Z`, href: `/app/notifications/open?notificationId=test-${n}`, reviewState: 'unread' as const}));
const ready: EmployeeNotifications = {state:'ready', kind:'notifications', items, observedAt:'2026-11-28T12:00:00Z', validForMs:45000, coverage:'complete'};
it('shows four newest permitted rows without grouping or changing the source list', () => {
  expect(latestNotifications(items).map(item => item.id)).toEqual(['test-5', 'test-4', 'test-3', 'test-2']);
  expect(items.map(item => item.id)).toEqual(['test-1','test-5','test-2','test-4','test-3']);
  const close = rs.fn();
  const html = renderToStaticMarkup(<NotificationPreviewItems ready={ready} refreshing={false} close={close} />);
  expect(html.match(/notificationId=/g)).toHaveLength(4);
  expect(html).not.toContain('notificationId=test-1');
  expect(html).toContain('See all');
  expect(html).toContain('href="/app/notifications"');
  expect(close).not.toHaveBeenCalled();
});
it.each(['en','es'] as const)('renders truthful loading, unavailable, empty and partial states in %s', lang => {
  const render = (snapshot: EmployeeNotifications | null, refreshing = false) => renderToStaticMarkup(<PortalLangProvider lang={lang}><NotificationPreviewItems ready={snapshot} refreshing={refreshing} close={()=>{}} /></PortalLangProvider>);
  expect(render(null, true)).toContain(lang === 'es' ? 'Cargando notificaciones' : 'Loading notifications');
  expect(render(null)).toContain(lang === 'es' ? 'Las notificaciones no cargaron' : 'Notifications didn’t load');
  expect(render({...ready,items:[]})).toContain(lang === 'es' ? 'Nada nuevo' : 'Nothing new');
  const partial=render({...ready,items:[],coverage:'partial'});
  expect(partial).toContain(lang === 'es' ? 'No pudimos verificar algunas notificaciones.' : 'Some notifications couldn’t be checked.');
  expect(partial).not.toContain(lang === 'es' ? 'Nada nuevo' : 'Nothing new');
  expect(partial).toContain(lang === 'es' ? 'Ver todas' : 'See all');
});
it('keeps the inbox wording for historical management summaries, without presenting old counts as current', () => {
  const snapshot = {...ready,items:[{...items[0],label:'Items need review',eventType:'MANAGER_REVIEW',count:16}]};
  const html=renderToStaticMarkup(<NotificationPreviewItems ready={snapshot} refreshing={false} close={()=>{}} />);
  expect(html).toContain('16 items were waiting');
  expect(html).not.toContain('16 waiting');
});

it.each(['en','es'] as const)('offers retry only for a failed read and describes offline and lost access in %s',lang=>{
 const render=(issue:'failed'|'ended'|'denied'|'offline',refreshing=false)=>renderToStaticMarkup(<PortalLangProvider lang={lang}><NotificationPreviewItems ready={null} refreshing={refreshing} issue={issue} onRetry={()=>{}} close={()=>{}}/></PortalLangProvider>);
 expect(render('failed')).toContain(lang==='es'?'Intentar de nuevo':'Try again');
 expect(render('failed',true)).toContain('aria-busy="true"');
 expect(render('offline')).toContain(lang==='es'?'Sin conexión':'You’re offline');
 expect(render('denied')).toContain(lang==='es'?'Ya no tienes acceso':'no longer have access');
 expect(render('ended')).toContain('href="/login"');
 for(const issue of ['offline','denied','ended'] as const)expect(render(issue)).not.toContain(lang==='es'?'Intentar de nuevo':'Try again');
});


it('marks only the opened unread preview notice without blocking navigation or marking the disclosure', async () => {
 const close=rs.fn(), mark=rs.fn(async()=>{});
 const snapshot={...ready,items:[{...items[0],reviewState:'unread' as const},{...items[1],reviewState:'read' as const}]};
 clickedLinks.clear();
 renderToStaticMarkup(<NotificationPreviewItems ready={snapshot} refreshing={false} close={close} onMarkRead={mark}/>);
 expect(mark).not.toHaveBeenCalled();
 clickedLinks.get(items[0].href)!();
 expect(close).toHaveBeenCalledTimes(1);expect(mark).toHaveBeenCalledWith(items[0].id);
 clickedLinks.get(items[1].href)!();clickedLinks.get('/app/notifications')!();
 expect(mark).toHaveBeenCalledTimes(1);
});
