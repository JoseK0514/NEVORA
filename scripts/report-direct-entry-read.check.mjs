import {test} from 'node:test';
import assert from 'node:assert/strict';
import {waitForProtectedQueueRead} from './report-direct-entry-browser-check.mjs';
test('a visible loader may precede the actual protected request',async()=>{
 const row={queueReads:0};let arrived;const incoming=new Promise(resolve=>{arrived=resolve;});
 const pending=waitForProtectedQueueRead(incoming,row,performance.now()+1000);
 setTimeout(()=>{row.queueReads++;arrived();},20);await pending;assert.equal(row.queueReads,1);
});
test('a loader without a real request cannot pass',async()=>{
 await assert.rejects(waitForProtectedQueueRead(new Promise(()=>{}),{queueReads:0},performance.now()+30),/original recovery deadline/);
});
test('an unrelated signal cannot replace the protected request',async()=>{
 await assert.rejects(waitForProtectedQueueRead(Promise.resolve(),{queueReads:0},performance.now()+1000),/actual protected queue read is held/);
});
