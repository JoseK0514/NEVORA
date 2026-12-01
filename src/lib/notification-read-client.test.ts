import {expect,it,rs} from '@rstest/core';
import {markNotificationRead} from './notification-read-client';
it('uses the normal session-bound same-origin command and preserves navigation with keepalive',async()=>{
 const fetcher=rs.fn(async()=>new Response('{}',{status:200}));
 await markNotificationRead('fictional-authority','fictional-notice',fetcher);
 expect(fetcher).toHaveBeenCalledWith('/api/notifications/read',expect.objectContaining({method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',keepalive:true,headers:{'Content-Type':'application/json','X-Nevora-Notification-Read':'1','X-Nevora-Employee-View':'fictional-authority'},body:JSON.stringify({notificationId:'fictional-notice'})}));
});
it('does not report a rejected or failed mark as read',async()=>{
 for(const status of [401,403,503])await expect(markNotificationRead('fictional','fictional',async()=>new Response('{}',{status}))).rejects.toThrow('Read not confirmed');
});
