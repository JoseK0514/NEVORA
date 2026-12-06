import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import {observeAttentionNotificationReads} from './attention-navigation-readiness.mjs';
const request=(path='/api/notifications',method='GET')=>({url:()=>`http://127.0.0.1:1234${path}`,method:()=>method});
test('navigation waits for the notification body, including a silent refresh',async()=>{
 const page=new EventEmitter(),finish=observeAttentionNotificationReads(page,'http://127.0.0.1:1234'),read=request();page.emit('request',read);
 let navigated=false;const waiting=finish().then(value=>{navigated=true;return value;});
 page.emit('response',read);await new Promise(resolve=>setTimeout(resolve,35));assert.equal(navigated,false);
 page.emit('requestfinished',read);assert.deepEqual(await waiting,{startedWith:1,pending:0});
});
test('an unfinished notification body fails within the original deadline',async()=>{
 const page=new EventEmitter(),finish=observeAttentionNotificationReads(page,'http://127.0.0.1:1234');page.emit('request',request());
 await assert.rejects(finish(performance.now()+30),/original recovery deadline/);
});
test('only owned notification GETs participate; failure remains available to fatal listeners',async()=>{
 const page=new EventEmitter(),finish=observeAttentionNotificationReads(page,'http://127.0.0.1:1234'),read=request();let errors=0;page.on('pageerror',()=>errors++);
 page.emit('request',request('/api/notifications','POST'));page.emit('request',request('/api/other'));page.emit('request',read);page.emit('requestfailed',read);page.emit('pageerror',new Error('fatal'));
 assert.deepEqual(await finish(),{startedWith:0,pending:0});assert.equal(errors,1);
});
