'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createPrivateSnapshotController,type PrivatePanelState} from '@/lib/private-snapshot-client';
import {parseEmployeeHours,type EmployeeHoursSnapshot,type HoursView,type HoursCorrectionResult} from '@/lib/employee-hours';
import {offlineListener, visibleWindowBlur} from '@/lib/offline-hold';
export function useHours(authority:string,view:HoursView,selection:string,edit:string|null){
 const [state,setState]=useState<PrivatePanelState<EmployeeHoursSnapshot>>({snapshot:null,paused:false,refreshing:true}),live=useRef<Extract<EmployeeHoursSnapshot,{state:'ready'}>|null>(null),control=useRef<ReturnType<typeof createPrivateSnapshotController<EmployeeHoursSnapshot>>|null>(null);
 useEffect(()=>{
  const controller=createPrivateSnapshotController<EmployeeHoursSnapshot>(next=>{live.current=!next.paused&&next.snapshot?.state==='ready'&&next.snapshot.authority===authority&&next.snapshot.view===view&&next.snapshot.selection===selection?next.snapshot:null;setState(next);},async signal=>{const response=await fetch('/api/employee/hours/'+view+'/'+encodeURIComponent(selection),{credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{Accept:'application/json','X-Nevora-Employee-View':authority}});if(response.status===401||response.status===403)return {state:'unavailable',reason:'access_denied'};if(!response.ok)throw Error('Hours unavailable');return response.json();},value=>{const read=parseEmployeeHours(value);return read.state==='ready'&&(read.authority!==authority||read.view!==view||read.selection!==selection)?{state:'unavailable',reason:'access_denied'}:read;},reason=>({state:'unavailable',reason}),()=>'read_failed');
  control.current=controller;let mounted=true;const pause=(event?:Event)=>{if(!visibleWindowBlur(event))controller.pause();},sync=()=>{controller.pause();if(document.visibilityState!=='hidden'&&navigator.onLine)controller.start();};
  document.addEventListener('visibilitychange',sync);const offline=offlineListener({pause:()=>controller.pause(),hold:()=>controller.hold()});for(const e of ['blur','pagehide'])window.addEventListener(e,pause);window.addEventListener('offline',offline);for(const e of ['pageshow','online','storage'])window.addEventListener(e,sync);void Promise.resolve().then(()=>{if(mounted)sync();});
  return()=>{mounted=false;live.current=null;controller.stop();control.current=null;document.removeEventListener('visibilitychange',sync);for(const e of ['blur','pagehide'])window.removeEventListener(e,pause);window.removeEventListener('offline',offline);for(const e of ['pageshow','online','storage'])window.removeEventListener(e,sync);};
 },[authority,view,selection]);
 const refresh=useCallback(()=>control.current?.refresh(),[]);
 const accept=useCallback((result:HoursCorrectionResult)=>{if(result.status==='denied'){live.current=null;control.current?.pause();setState({snapshot:{state:'unavailable',reason:'access_denied'},paused:false,refreshing:false});}else control.current?.refresh();},[]);
 const read=!state.paused&&state.snapshot?.state==='ready'&&state.snapshot.authority===authority&&state.snapshot.view===view&&state.snapshot.selection===selection?state.snapshot:null;
 const allowed=()=>{const current=live.current;if(!current||current.view!=='corrections'||current.data.snapshot.state!=='ready'||!navigator.onLine)return false;const url=new URL(window.location.href);return url.pathname==='/app/my-time'&&url.searchParams.get('view')==='corrections'&&url.searchParams.get('edit')===edit&&(url.searchParams.get('requestId')??(edit?.startsWith('entry:')?'target:'+edit.slice(6):edit?.startsWith('break:')?'target:'+edit.split(':')[1]:'list'))===current.selection;};
 return {state,read,refresh,accept,allowed};
}
