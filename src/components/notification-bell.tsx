'use client';
import {usePathname} from 'next/navigation';
import {useEffect,useId,useRef,useState} from 'react';
import {markNotificationRead} from '@/lib/notification-read-client';
import {NotificationPreview} from './notification-preview';
import styles from './notification-preview.module.css';
import {BellIcon} from '@phosphor-icons/react/dist/ssr/Bell';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import {SHELL_WORDS} from './shell-copy';
import {createPrivateSnapshotController,PRIVATE_SESSION_ENDED,type PrivatePanelState} from '../lib/private-snapshot-client';
import {parseEmployeeView,type EmployeeViewSnapshot} from '../lib/employee-view';

const expired = Symbol('expired notification session');
type BellSnapshot = EmployeeViewSnapshot | {state:'unavailable';reason:'access_denied';ended:true};

/** The private notifications snapshot (existing lifetime/fencing and inbox DTO), shared by the bell and the count. */
export function useNotificationsSnapshot(authority:string){
 const [state,setState]=useState<PrivatePanelState<BellSnapshot>>({snapshot:null,paused:false,refreshing:true});
 const [sessionEnded,setSessionEnded]=useState(false);
 const control=useRef<ReturnType<typeof createPrivateSnapshotController<BellSnapshot>>|null>(null);
 useEffect(()=>{
  const controller=createPrivateSnapshotController<BellSnapshot>(setState,async signal=>{
   const response=await fetch('/api/notifications',{cache:'no-store',credentials:'same-origin',redirect:'error',signal,headers:{'X-Nevora-Employee-View':authority}});
   if(response.status===401||response.status===403){
    void response.body?.cancel().catch(()=>undefined);
    return response.status===401?expired:{state:'unavailable',reason:'access_denied'};
   }
   if(!response.ok)throw Error('Notifications unavailable');return response.json();
  },value=>value===expired?{state:'unavailable',reason:'access_denied',ended:true}:parseEmployeeView(value,'notifications'),reason=>({state:'unavailable',reason}),()=> 'read_failed');
  control.current=controller;let mounted=true,active=false,ended=false;
  const pause=()=>{active=false;controller.pause();};
  const endSession=()=>{ended=true;setSessionEnded(true);pause();};
  const sync=(event?:Event)=>{
   if(ended)return;
   if(document.visibilityState==='hidden'||!navigator.onLine){pause();return;}
   if(active&&event?.type!=='nevora:notifications-changed')return;
   pause();active=true;controller.start();
  };
  document.addEventListener('visibilitychange',sync);
  window.addEventListener(PRIVATE_SESSION_ENDED,endSession);
  for(const event of ['pagehide','offline'])window.addEventListener(event,pause);
  for(const event of ['focus','pageshow','online','nevora:notifications-changed'])window.addEventListener(event,sync);
  void Promise.resolve().then(()=>{if(mounted)sync();});
  return ()=>{mounted=false;controller.stop();control.current=null;window.removeEventListener(PRIVATE_SESSION_ENDED,endSession);document.removeEventListener('visibilitychange',sync);for(const event of ['pagehide','offline'])window.removeEventListener(event,pause);for(const event of ['focus','pageshow','online','nevora:notifications-changed'])window.removeEventListener(event,sync);};
 },[authority]);
 const ready=!state.paused&&state.snapshot?.state==='ready'&&state.snapshot.kind==='notifications'?state.snapshot:null;
 const count=ready?.items.filter(item=>item.reviewState==='unread').length;
 const partial=ready?.coverage==='partial';
 const issue = sessionEnded || (state.snapshot && 'ended' in state.snapshot) ? 'ended' : state.snapshot?.state==='unavailable' && state.snapshot.reason==='access_denied' ? 'denied'
  : state.paused && typeof navigator!=='undefined' && !navigator.onLine ? 'offline' : state.paused ? 'paused'
  : state.snapshot?.state==='unavailable' ? 'failed' : undefined;
 const retry = () => {if(issue==='failed' && !state.refreshing && navigator.onLine && document.visibilityState!=='hidden') control.current?.refresh();};
 return {ready,count,partial,refreshing:state.refreshing,issue,retry} as const;
}

/** The bell uses the existing private snapshot lifetime/fencing and inbox DTO. */
export function NotificationBell({authority,markReadAllowed=false}:{authority:string;markReadAllowed?:boolean}) {
 const pathname=usePathname();
 const trigger=useRef<HTMLButtonElement>(null),id=useId();
 const [open,setOpen]=useState(false);
 const {ready,count,partial,refreshing,issue,retry}=useNotificationsSnapshot(authority);
 const state={refreshing},W=SHELL_WORDS[usePortalLang()];
 const label=ready?W.bellUnread(count??0,!!partial):state.refreshing?W.bellChecking:W.bellUnknown;
 return <><button ref={trigger} type="button" popoverTarget={id} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} className="portal-notification-bell" aria-current={pathname==='/app/notifications'?'page':undefined} aria-label={label} title={label} data-state={ready?'ready':state.refreshing?'loading':'unavailable'}>
  {/* Phase 9 (Nov 18, 2026): one bell, Phosphor Bell bold at the 20px control size, at every width (desktop drew
    * BellSimple and phones Bell). */}
  <span className={styles.bellRing} aria-hidden="true" />
  <BellIcon size={20} weight="bold" aria-hidden="true" focusable="false"/>
  {typeof count==='number'&&count>0?<span className="portal-notification-count" aria-hidden="true">{count}{partial?'+':''}</span>:!ready&&!state.refreshing?<span className="portal-notification-unavailable" aria-hidden="true">—</span>:null}
 </button><NotificationPreview id={id} trigger={trigger} ready={ready} refreshing={refreshing} issue={issue} onRetry={retry} onMarkRead={markReadAllowed?id=>markNotificationRead(authority,id):undefined} onOpenChange={setOpen} pathname={pathname} /></>;
}

/** v5 One look (More page): the unread count beside Notifications, from the same private snapshot; nothing when zero. */
export function NotificationCount({authority}:{authority:string}) {
 const {count,partial}=useNotificationsSnapshot(authority),W=SHELL_WORDS[usePortalLang()];
 return typeof count==='number'&&count>0?<span className="q-count" aria-label={W.bellUnreadVisible(count,!!partial)}>{count}{partial?'+':''}</span>:null;
}
