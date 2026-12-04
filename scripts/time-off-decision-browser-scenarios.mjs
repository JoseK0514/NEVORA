import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';

/** Owned fictional database only. query returns rows, never a production connector. */
export async function timeOffDecisionScenarios({page,origin,query,employeeId,evidence,label,lang='en',checkDefaultSubmit=true}) {
 await mkdir(evidence,{recursive:true});const results=[];
 const [available] = await query("SELECT d::date::text AS date FROM generate_series(current_date,current_date+20,interval '1 day') d WHERE NOT EXISTS(SELECT 1 FROM shifts s JOIN schedules p ON p.id=s.schedule_id WHERE s.employee_id=$1 AND p.status='PUBLISHED' AND s.date BETWEEN d::date-1 AND d::date+1) ORDER BY d LIMIT 1",[employeeId]);
 assert.ok(available?.date,'Fictional date inside the list staffing window without a published assignment');
 for(const [surface,decision] of [['detail','APPROVED'],['list','APPROVED'],['list','DENIED'],['inbox','APPROVED'],['approved','CANCELLED']]) {
  const id=randomUUID(),initial=surface==='approved'?'APPROVED':'PENDING';
  await query("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,reason,status,reviewed_by,reviewed_at) VALUES($1,$2,$4,$4,'Decision journey fixture',$3,CASE WHEN $3='APPROVED' THEN 'QAOWNER' END,CASE WHEN $3='APPROVED' THEN now() END)",[id,employeeId,initial,available.date]);
  const row=async()=> (await query('SELECT status,decline_note FROM time_off_requests WHERE id=$1',[id]))[0];
  await page.goto(origin+(surface==='detail'?'/app/requests?tab=pending&requestId='+id:surface==='approved'?'/app/requests?tab=approved':surface==='inbox'?'/app/inbox?filter=requests':'/app/requests?tab=pending'));
  if(surface==='inbox') {
   const request=page.locator(`a[href*="requestId=${id}"]`).first();await request.waitFor();await request.click();await page.waitForURL(url=>url.pathname==='/app/requests'&&url.searchParams.get('requestId')===id);
  }
  let posts=0;const observe=async route=>{if(route.request().method()==='POST'){posts++;await new Promise(resolve=>setTimeout(resolve,600));}await route.continue();};
  await page.route('**/app/requests*',observe);
  try {
   let form;
   if(surface==='approved') {
    // The data attribute binds this control to the exact seeded request, regardless of sorting and other approvals.
    const control=page.locator(`.pto-cancel[data-request-id="${id}"]`);
    await control.locator('button').click();await control.locator('.b-ask__keep').click();
    assert.equal((await row()).status,'APPROVED');assert.equal(posts,0);
    await control.locator('button').click();form=control.locator('form');
   } else {
    form=surface==='list'?page.locator(`#request-${id} form`):page.locator('form.c-request__decide');await form.waitFor();
    if(checkDefaultSubmit){await form.evaluate(form=>form.requestSubmit());await page.waitForTimeout(100);assert.equal(posts,0,'No action without an explicit decision button');}
    const opener=()=>form.locator('button[type="button"]').filter({hasText:lang==='es'?'Rechazar':'Decline'}).first();
    await opener().click();await form.locator('.b-ask__keep').click();assert.equal(posts,0);assert.equal((await row()).status,'PENDING');
    if(decision==='DENIED'){await opener().click();await form.locator('textarea').fill('Fictional decline note');}
   }
   const submit=form.locator(`button[type="submit"][value="${decision}"]`);await submit.waitFor();
   // The seeded date has no overlaps. While the check is pending, an approval
   // deliberately stays on the request so the reviewer can verify coverage.
   if(surface==='detail'||surface==='inbox')await page.locator('section.ls-check[data-check="clear"]').waitFor();
   // Two submissions in the same browser turn prove the synchronous guard; pending UI must still disable both paths.
   await submit.evaluate(button=>{button.form.requestSubmit(button);button.form.requestSubmit(button);});
   await page.waitForFunction(()=>[...document.querySelectorAll('button[type="submit"]')].some(button=>button.disabled));
   assert.ok(await form.locator('[aria-busy="true"]:visible').count()>0,'Busy feedback on the selected decision');
   assert.equal(await submit.isDisabled(),true);
   const keep=form.locator('.b-ask__keep');if(await keep.count())assert.equal(await keep.isDisabled(),true);
   const start=Date.now();while((await row()).status!==decision){if(Date.now()-start>15000)throw Error('Decision not stored: '+id);await page.waitForTimeout(50);}
   // A decision opened from Inbox returns there; one opened in Requests (detail or list) stays in Requests.
   await page.waitForURL(url=>surface==='inbox'?url.pathname==='/app/inbox':url.pathname==='/app/requests'&&!url.searchParams.has('requestId')&&url.searchParams.get('tab')===(surface==='approved'?'approved':'pending'));
   // URL and SQL may settle before React replaces the pending controls. Wait for the actual completed surface.
   await (surface==='approved'?page.locator(`.pto-cancel[data-request-id="${id}"]`):surface==='list'?page.locator(`#request-${id}`):page.locator('form.c-request__decide')).waitFor({state:'hidden'});
   await page.unroute('**/app/requests*',observe);assert.equal(posts,1,'Exactly one POST for explicit confirmation');
   const stored=await row();assert.equal(stored.decline_note,decision==='DENIED'?'Fictional decline note':null);
   await page.screenshot({path:`${evidence}/${label}-${lang}-${surface}-${decision}.png`,fullPage:false});
   results.push({surface,decision,requestId:id,keepPosts:0,decisionPosts:posts,busy:true,stored});
  } finally {await page.unroute('**/app/requests*',observe);await writeFile(`${evidence}/${label}-${lang}-decisions.json`,JSON.stringify(results,null,2));}
 }
 return results;
}

/** Drive a real pending request over a published shift. Drop only the first
 * action response; the subsequent checks use the signed-in server and DB. */
export async function timeOffRepairRecoveryScenario({page,origin,query,employeeId,date,shiftId,replacementId,evidence,label}){
 const id='qa-legacy-leave-'+randomUUID();
 await query("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status) VALUES($1,$2,$3,$3,'PENDING')",[id,employeeId,date]);
 const status=async()=>(await query('SELECT status,reviewed_by FROM time_off_requests WHERE id=$1',[id]))[0];
 const detail=origin+'/app/requests?tab=pending&requestId='+encodeURIComponent(id);
 await page.goto(detail);
 await page.locator('.ls-check[data-check="conflicts"]').waitFor();
 const submit=()=>page.locator('form.c-request__decide button[type=submit][value=APPROVED]');
 async function dropOne(afterSave){
  let used=false;
  const drop=async route=>{
   if(used||route.request().method()!=='POST'||!route.request().headers()['next-action'])return route.continue();
   used=true;
   if(afterSave)await route.fetch();
   await route.abort('failed');
  };
  await page.route('**/app/requests*',drop);
  try{
   await submit().click();
   await page.getByText(afterSave?'Your decision was saved.':'This request is still waiting. Decide again.',{exact:true}).waitFor();
   assert.ok(used,'Intercepted one browser action');
  }finally{await page.unroute('**/app/requests*',drop);}
 }
 await dropOne(false);
 assert.equal((await status()).status,'PENDING');
 await dropOne(true);
 assert.deepEqual(await status(),{status:'APPROVED',reviewed_by:'QAOWNER'});
 await page.getByRole('link',{name:'View request',exact:true}).click();
 // A recovery link can point to the page already on screen; force a fresh read
 // only by using the normal browser link the UI offers.
 await page.getByRole('link',{name:/Fill shift/}).first().waitFor();
 const repair=await page.getByRole('link',{name:/Fill shift/}).first().getAttribute('href');
 await page.getByRole('link',{name:/Fill shift/}).first().click();
 const note=page.locator('.ls-repair:visible').first();
 await note.getByRole('link',{name:'Open the shift'}).click();
 await page.waitForURL(url=>url.pathname==='/app/schedule/edit'&&url.searchParams.get('shiftId')===shiftId);
 const person=page.locator('select[name=employeeId]:visible').first();
 await person.selectOption(replacementId);
 const editorId=await person.evaluate(select=>select.form.id);
 // Phones put Save in the header and associate it with the edit form.
 await page.locator(`button[type=submit][form="${editorId}"]:visible, form[id="${editorId}"] .c-shift__submit:visible`).first().click();
 await page.waitForFunction(()=>!location.pathname.endsWith('/edit'));
 assert.equal((await query('SELECT employee_id FROM shifts WHERE id=$1',[shiftId]))[0].employee_id,replacementId);
 await page.goto(origin+repair);
 await page.locator('.ls-repair:visible').first().getByRole('link',{name:'Open the shift'}).waitFor();
 await page.screenshot({path:evidence+'/'+label+'-repair-still-needs-publication.png'});
 return {id,repair,shiftId,replacementId};
}
