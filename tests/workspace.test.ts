import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';

// Dedicated temporary database. No user data or live SMS/Google services are touched.
const originalCwd=process.cwd();
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mirchi-workspace-test-'));
process.chdir(tmp);
const db=await import('../server/db.js');
const {installWorkspace,hasAdminSession,sameOrigin,calendarICS,validDate,verifyGoogleToken}=await import('../server/workspace.js');
const d=db.getDb();
const a=db.createStudent('a@test.invalid','Student A','hash','salt');
const b=db.createStudent('b@test.invalid','Student B','hash','salt');
const adminKey='test-admin-'+crypto.randomUUID();process.env.ADMIN_API_KEY=adminKey;
delete process.env.GOOGLE_CLIENT_ID;delete process.env.GOOGLE_CLIENT_SECRET;delete process.env.PUBLIC_ORIGIN;delete process.env.TWILIO_ACCOUNT_SID;
const app=express();app.use('/api',sameOrigin);app.use(express.json());
const requireAdmin=(req:any,res:any,next:any)=>hasAdminSession(req,adminKey)?next():res.status(401).json({error:'Unauthorized'});
installWorkspace(app,{currentStudent:req=>db.getStudentPublic(String(req.headers['x-test-student']||'')),startStudentSession:(s,_req,res)=>res.setHeader('X-Test-Student',s.id),requireAdmin,rateLimit:()=>((_req,_res,next)=>next()),adminKey});
let server:any,base:string;
before(async()=>{server=await new Promise<any>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});base='http://127.0.0.1:'+server.address().port;});
after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));process.chdir(originalCwd);d.close();fs.rmSync(tmp,{recursive:true,force:true});});
const call=async(route:string,student='',method='GET',data?:any,extra:any={})=>{const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json',...(student?{'x-test-student':student}:{}),...extra},body:data===undefined?undefined:JSON.stringify(data)});return {r,data:await r.json()};};

test('private calendar, project, and draft routes reject anonymous requests',async()=>{
 for(const route of ['/api/student/calendar','/api/student/completed-projects','/api/student/work-drafts'])assert.equal((await call(route)).r.status,401);
});
test('calendar validates actual dates and isolates student ownership',async()=>{
 assert.equal(validDate('2026-02-31'),false);assert.equal(validDate('2028-02-29'),true);
 assert.equal((await call('/api/student/calendar',a.id,'POST',{title:'Bad date',date:'2026-02-31',category:'contest'})).r.status,400);
 const created=await call('/api/student/calendar',a.id,'POST',{title:'ICPC prep',date:'2026-11-25',category:'contest',reminder_days:1});assert.equal(created.r.status,201);
 assert.equal((await call('/api/student/calendar',b.id)).data.items.length,0);
 assert.equal((await call('/api/student/calendar/'+created.data.id,b.id,'DELETE')).r.status,404);
 assert.equal((await call('/api/student/calendar',a.id)).data.items.length,1);
});
test('calendar aggregates saved events, exact opportunity deadlines, and unfinished tasks',async()=>{
 d.prepare("INSERT INTO events(id,name,organizer,city,mode,start_date,end_date,tags,url) VALUES('ev','Hack','Org','Delhi','Online','2026-11-30','2026-12-01','[]','https://example.com')").run();
 d.prepare("INSERT INTO student_saved_items(student_id,kind,item_id) VALUES(?,'event','ev')").run(a.id);
 db.createStudentTrackerItem(a.id,{kind:'interview',title:'Practice interview',due_date:'2026-11-24',status:'Planned'});
 const items=(await call('/api/student/calendar',a.id)).data.items;assert.ok(items.some((x:any)=>x.title==='Hack'));assert.ok(items.some((x:any)=>x.title==='Practice interview'));
 const ics=calendarICS(items);assert.ok(ics.includes('BEGIN:VALARM'));assert.ok(ics.includes('DTSTART;VALUE=DATE:20261125'));assert.ok(ics.includes('DTEND;VALUE=DATE:20261126'));
 assert.ok(calendarICS([{id:'injection',title:'one\nEND:VEVENT',date:'2026-11-25',notes:'é'.repeat(100),reminder_days:-1}]).includes('SUMMARY:one\\nEND:VEVENT'));
});
test('finished project completes only the owner tracker and supports editing without duplication',async()=>{
 const tracker=db.createStudentTrackerItem(a.id,{kind:'project',title:'Portfolio',status:'In progress'});
 const payload={tracker_id:tracker,title:'Portfolio',description:'Built a responsive portfolio.',skills:'HTML, CSS',github_url:'https://github.com/example/project',completed_date:'2026-11-17'};
 assert.equal((await call('/api/student/completed-projects',b.id,'POST',payload)).r.status,404);
 const result=await call('/api/student/completed-projects',a.id,'POST',payload);assert.equal(result.r.status,201);
 assert.equal(db.listStudentTrackerItems(a.id).find(x=>x.id===tracker).status,'Completed');
 assert.equal((await call('/api/student/completed-projects',b.id)).data.projects.length,0);
 assert.equal((await call('/api/student/completed-projects',b.id,'POST',{...payload,tracker_id:'',id:result.data.id})).r.status,404);
 assert.equal((await call('/api/student/completed-projects',a.id,'POST',{...payload,impact:'Added keyboard navigation.'})).r.status,200);
 assert.equal((await call('/api/student/completed-projects',a.id)).data.projects.length,1);
 assert.equal((await call('/api/student/completed-projects',a.id,'POST',{...payload,github_url:'javascript:alert(1)'})).r.status,400);
});
test('resume and portfolio drafts persist privately and appear in account export',async()=>{
 assert.equal((await call('/api/student/work-drafts',a.id,'PUT',{resume_text:'My real work',portfolio_fields:{pfName:'A',projTitle1:'Portfolio',unknown:'ignored'}})).r.status,200);
 assert.equal((await call('/api/student/work-drafts',a.id)).data.resume_text,'My real work');
 assert.deepEqual((await call('/api/student/work-drafts',b.id)).data.portfolio_fields,{});
 assert.equal((await call('/api/student/work-drafts',a.id)).data.portfolio_fields.unknown,undefined);
 const exported=db.getStudentDataExport(a.id);assert.equal(exported.completed_projects.length,1);assert.equal(exported.work_drafts.resume_text,'My real work');
});
test('admin login issues HttpOnly cookie, rejects students and wrong keys, and logout revokes it',async()=>{
 assert.equal((await call('/api/admin/overview',a.id)).r.status,401);
 assert.equal((await call('/api/auth/admin/login','','POST',{key:'wrong'})).r.status,401);
 const login=await call('/api/auth/admin/login','','POST',{key:adminKey});assert.equal(login.r.status,200);
 const header=login.r.headers.get('set-cookie')!;assert.match(header,/HttpOnly/);assert.match(header,/SameSite=Lax/);
 const Cookie=header.split(';')[0];assert.equal((await call('/api/admin/overview','','GET',undefined,{Cookie})).r.status,200);
 await call('/api/auth/admin/logout','','POST',{}, {Cookie});assert.equal((await call('/api/admin/overview','','GET',undefined,{Cookie})).r.status,401);
});
test('cross-origin mutation is blocked; unconfigured providers fail closed',async()=>{
 assert.equal((await call('/api/auth/admin/login','','POST',{key:adminKey},{Origin:'https://evil.example'})).r.status,403);
 assert.equal((await call('/api/auth/phone/start','','POST',{phone:'+919876543210'})).r.status,503);
 const config=(await call('/api/auth/providers')).data;assert.equal(config.google,false);assert.equal(config.phone,false);
 const r=await fetch(base+'/api/auth/google/start',{redirect:'manual'});assert.equal(r.headers.get('location'),'/?auth_error=google_unavailable');
});
test('Google ID token verifies cryptographic signature and rejects wrong nonce, audience, expiry, and tampering',async()=>{
 const pair=crypto.generateKeyPairSync('rsa',{modulusLength:2048}),jwk:any=pair.publicKey.export({format:'jwk'});jwk.kid='test';
 const originalFetch=globalThis.fetch;
 globalThis.fetch=(async(input:any,options:any)=>String(input)==='https://www.googleapis.com/oauth2/v3/certs'?new Response(JSON.stringify({keys:[jwk]}),{status:200}):originalFetch(input,options)) as any;
 const sign=(extra:any={})=>{const head=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url'),body=Buffer.from(JSON.stringify({iss:'https://accounts.google.com',aud:'client',exp:Date.now()/1000+60,iat:Date.now()/1000,nonce:'nonce',email_verified:true,sub:'google-user',email:'a@example.com',...extra})).toString('base64url');return head+'.'+body+'.'+crypto.sign('RSA-SHA256',Buffer.from(head+'.'+body),pair.privateKey).toString('base64url');};
 try{assert.equal((await verifyGoogleToken(sign(),'client','nonce')).sub,'google-user');await assert.rejects(verifyGoogleToken(sign(),'other','nonce'));await assert.rejects(verifyGoogleToken(sign(),'client','bad'));await assert.rejects(verifyGoogleToken(sign({exp:1}),'client','nonce'));await assert.rejects(verifyGoogleToken(sign({email_verified:false}),'client','nonce'));const jwt=sign();await assert.rejects(verifyGoogleToken(jwt.slice(0,-5)+'aaaaa','client','nonce'));}finally{globalThis.fetch=originalFetch;}
});
test('phone verification binds challenge to browser and accepts a code only once (mock provider)',async()=>{
 process.env.TWILIO_ACCOUNT_SID='test';process.env.TWILIO_AUTH_TOKEN='test';process.env.TWILIO_VERIFY_SERVICE_SID='test';
 const originalFetch=globalThis.fetch;
 globalThis.fetch=(async(input:any,options:any)=>String(input).startsWith('https://verify.twilio.com/')?new Response(JSON.stringify({status:String(input).endsWith('VerificationCheck')?(String(options.body).includes('Code=123456')?'approved':'pending'):'pending'}),{status:200}):originalFetch(input,options)) as any;
 try{
  const start=await call('/api/auth/phone/start','','POST',{phone:'+15555550123',name:'Phone tester'});assert.equal(start.r.status,200);const Cookie=start.r.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await call('/api/auth/phone/check','','POST',{code:'123456'})).r.status,400);
  assert.equal((await call('/api/auth/phone/check','','POST',{code:'000000'},{Cookie})).r.status,401);
  const verified=await call('/api/auth/phone/check','','POST',{code:'123456'},{Cookie});assert.equal(verified.r.status,200);assert.equal(verified.data.student.email,'');
  assert.equal((await call('/api/auth/phone/check','','POST',{code:'123456'},{Cookie})).r.status,400);
 }finally{globalThis.fetch=originalFetch;delete process.env.TWILIO_ACCOUNT_SID;}
});
test('existing email requires explicit Google linking, then Google signs into the same student',async()=>{
 const pair=crypto.generateKeyPairSync('rsa',{modulusLength:2048}),jwk:any=pair.publicKey.export({format:'jwk'});jwk.kid='link-test';
 const originalFetch=globalThis.fetch;
 process.env.GOOGLE_CLIENT_ID='link-client';process.env.GOOGLE_CLIENT_SECRET='test-secret';process.env.PUBLIC_ORIGIN=base;
 let nonce='';
 globalThis.fetch=(async(input:any,options:any)=>{
  if(String(input)==='https://www.googleapis.com/oauth2/v3/certs')return new Response(JSON.stringify({keys:[jwk]}));
  if(String(input)==='https://oauth2.googleapis.com/token'){
   const header=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url');
   const body=Buffer.from(JSON.stringify({iss:'https://accounts.google.com',aud:'link-client',exp:Date.now()/1000+60,iat:Date.now()/1000,nonce,email_verified:true,email:a.email,sub:'linked-google-user'})).toString('base64url');
   return new Response(JSON.stringify({id_token:header+'.'+body+'.'+crypto.sign('RSA-SHA256',Buffer.from(header+'.'+body),pair.privateKey).toString('base64url')}));
  }
  return originalFetch(input,options);
 }) as any;
 const flow=async(link=false,student='')=>{
  const headers=student?{'x-test-student':student}:{};
  const start=await fetch(base+'/api/auth/google/start'+(link?'?link=1':''),{headers,redirect:'manual'});
  const location=new URL(start.headers.get('location')!);nonce=location.searchParams.get('nonce')!;
  return fetch(base+'/api/auth/google/callback?code=test&state='+location.searchParams.get('state'),{redirect:'manual',headers:{...headers,Cookie:start.headers.get('set-cookie')!.split(';')[0]}});
 };
 try{
  assert.equal((await flow()).headers.get('location'),'/?auth_error=existing_account');
  assert.equal(d.prepare("SELECT count(*) AS n FROM auth_identities WHERE provider='google'").get()!.n,0);
  assert.equal((await flow(true,a.id)).headers.get('location'),'/?auth_success=google');
  const login=await flow();assert.equal(login.headers.get('x-test-student'),a.id);
  assert.equal(d.prepare("SELECT student_id FROM auth_identities WHERE provider='google'").get()!.student_id,a.id);
  assert.equal(db.getStudentByEmail(a.email)!.id,a.id);
 }finally{globalThis.fetch=originalFetch;delete process.env.GOOGLE_CLIENT_ID;delete process.env.GOOGLE_CLIENT_SECRET;delete process.env.PUBLIC_ORIGIN;}
});
