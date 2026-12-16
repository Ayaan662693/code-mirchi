import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import crypto from 'node:crypto';
import {totp,consumeAdminCode} from '../server/security.js';
const root=path.resolve(import.meta.dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mirchi-security-test-'));
const secret='JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',adminKey=crypto.randomBytes(32).toString('hex');
let child:any,base:string,adminCookie='',studentCookie='',studentId='',logs='';
const payloads:any={events:{name:'Test event',start:'2027-01-01',end:'2027-01-02',url:'https://example.com'},opportunities:{company:'Test company',role_title:'Test role',apply_url:'https://example.com'},projects:{title:'Test project',tagline:'Isolated test'}};
async function call(route:string,data?:any,cookie='',extra:any={}){
 const r=await fetch(base+route,{redirect:'manual',method:data===undefined?'GET':'POST',headers:{...(data===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...extra},body:data===undefined?undefined:JSON.stringify(data)});
 const text=await r.text();let body:any;try{body=JSON.parse(text);}catch{body=text;}
 return {r,body,text};
}
const cookieOf=(r:Response)=>r.headers.get('set-cookie')!.split(';')[0];
async function google(email='student@test.invalid',subject='test-subject',overrides:any={},cookieOverride?:string){
 const start=await call('/api/auth/google/start');const url=new URL(start.r.headers.get('location')!);
 const claims={email,sub:subject,nonce:url.searchParams.get('nonce'),...overrides};
 const code=Buffer.from(JSON.stringify(claims)).toString('base64url');
 return call('/api/auth/google/callback?'+new URLSearchParams({state:url.searchParams.get('state')!,code}),undefined,cookieOverride??cookieOf(start.r));
}
before(async()=>{
 fs.copyFileSync(path.join(root,'index.html'),path.join(tmp,'index.html'));
 fs.writeFileSync(path.join(tmp,'private.json'),'{"should":"never be public"}');
 const listener=createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=(listener.address() as any).port;await new Promise<void>(resolve=>listener.close(()=>resolve()));base='http://127.0.0.1:'+port;
 const env={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'test',PORT:String(port),HOST:'127.0.0.1',TRUST_PROXY:'0',ADMIN_API_KEY:adminKey,ADMIN_TOTP_SECRET:secret,GOOGLE_CLIENT_ID:'isolated-client',GOOGLE_CLIENT_SECRET:'isolated-secret',PUBLIC_ORIGIN:base,DATABASE_PATH:path.join(tmp,'data.db'),BACKUP_DIR:path.join(tmp,'backups')};
 child=spawn(process.execPath,['--import',path.join(root,'node_modules/tsx/dist/loader.mjs'),'--import',path.join(root,'tests/fixtures/google-provider.mjs'),path.join(root,'server.ts')],{cwd:tmp,env,stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',(x:any)=>logs+=x);child.stderr.on('data',(x:any)=>logs+=x);
 for(let i=0;i<100;i++){try{const r=await call('/healthz');if(r.r.status===200)return;}catch{}await new Promise(r=>setTimeout(r,50));}
 throw new Error('Test server failed to start: '+logs);
});
after(async()=>{if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill('SIGTERM');await exited;}fs.rmSync(tmp,{recursive:true,force:true});});
test('public server rejects anonymous publication and key-only admin bypass',async()=>{
 for(const route of ['events','opportunities','projects']){
  assert.equal((await call('/api/'+route,payloads[route])).r.status,401);
  assert.equal((await call('/api/'+route,payloads[route],'',{'x-admin-key':adminKey})).r.status,401);
 }
 for(const route of ['/api/admin/overview','/api/student/export','/api/student/learning'])assert.equal((await call(route)).r.status,401);
 for(const route of ['/api/auth/register','/api/auth/login','/api/auth/phone/start','/api/auth/phone/check'])assert.equal((await call(route,{email:'x@example.com',password:'a-long-test-password'})).r.status,410);
});
test('Google checks browser binding and verified email, rotates legacy sessions and preserves data',async()=>{
 assert.match((await google('student@test.invalid','test-subject',{},'cm_oauth=wrong')).r.headers.get('location')!,/auth_error=expired/);
 assert.match((await google('student@test.invalid','test-subject',{email_verified:false})).r.headers.get('location')!,/auth_error=google_failed/);
 const legacy=new DatabaseSync(path.join(tmp,'data.db'));const oldToken='legacy-session-token';
 legacy.prepare("INSERT INTO students(id,email,display_name,password_hash,password_salt) VALUES('legacy-student','student@test.invalid','Existing student','old-hash','salt')").run();
 legacy.prepare("INSERT INTO student_profiles(student_id) VALUES('legacy-student')").run();legacy.prepare("INSERT INTO student_settings(student_id) VALUES('legacy-student')").run();
 legacy.prepare("INSERT INTO student_task_progress(student_id,task_id,completed) VALUES('legacy-student','old-task',1)").run();
 legacy.prepare("INSERT INTO student_sessions(token_hash,student_id,expires_at) VALUES(?,'legacy-student',?)").run(crypto.createHash('sha256').update(oldToken).digest('hex'),Date.now()+60000);legacy.close();
 assert.equal((await call('/api/auth/me',undefined,'cm_student='+oldToken)).r.status,401);
 assert.match((await google()).r.headers.get('location')!,/auth_error=google_failed/);
 const login=await google('student@test.invalid','test-subject',{hd:'test.invalid'});assert.equal(login.r.headers.get('location'),'/?auth_success=google');
 const cookies=login.r.headers.getSetCookie();studentCookie=cookies.find(x=>x.startsWith('cm_student='))!.split(';')[0];
 assert.match(cookies.find(x=>x.startsWith('cm_student='))!,/HttpOnly; SameSite=Lax/);
 const me=await call('/api/auth/me',undefined,studentCookie);assert.equal(me.r.status,200);studentId=me.body.student.id;assert.equal(studentId,'legacy-student');assert.equal(me.body.progress['old-task'],true);
 assert.equal((await call('/api/events',payloads.events,studentCookie)).r.status,401);
});
test('admin requires both factors, rejects replay, permits publishing and revokes logout',async()=>{
 assert.equal((await call('/api/auth/admin/login',{key:adminKey})).r.status,401);
 const code=totp(secret,Math.floor(Date.now()/30000));
 const login=await call('/api/auth/admin/login',{key:adminKey,code});assert.equal(login.r.status,200);adminCookie=cookieOf(login.r);
 assert.equal((await call('/api/auth/admin/login',{key:adminKey,code})).r.status,401);
 assert.equal((await call('/api/admin/overview',undefined,adminCookie)).r.status,200);
 for(const route of ['events','opportunities','projects'])assert.equal((await call('/api/'+route,payloads[route],adminCookie)).r.status,201);
 assert.equal((await call('/api/events')).body.count,1);assert.equal((await call('/api/projects')).body.count,1);
 assert.equal((await call('/api/auth/admin/logout',{},adminCookie)).r.status,200);
 assert.equal((await call('/api/admin/overview',undefined,adminCookie)).r.status,401);
});
test('cross-origin writes and arbitrary files are blocked; HTML has unique CSP nonces',async()=>{
 assert.equal((await call('/api/student/account',{display_name:'evil'},studentCookie,{Origin:'https://evil.example'})).r.status,403);
 const a=await call('/'),b=await call('/');assert.equal(a.r.status,200);
 const csp=a.r.headers.get('content-security-policy')!;assert.match(csp,/frame-ancestors 'none'/);assert.match(csp,/script-src-attr 'none'/);assert.doesNotMatch(csp.split(';')[1],/unsafe-inline|unsafe-eval/);
 assert.equal(a.r.headers.get('x-frame-options'),'DENY');assert.equal(a.r.headers.get('x-powered-by'),null);
 const nonce=/nonce-([^']+)/.exec(csp)![1];assert.ok(a.text.includes('nonce="'+nonce+'"'));assert.notEqual(a.r.headers.get('content-security-policy'),b.r.headers.get('content-security-policy'));
 for(const route of ['/.env','/data.db','/private.json','/server.ts','/server/db.ts','/tests/fixtures/google-provider.mjs','/dist/server.cjs','/package-lock.json','/assets/../private.json'])assert.equal((await call(route)).r.status,404,route);
});
test('one student cannot read another student’s private learning data',async()=>{
 const saved=await fetch(base+'/api/student/learning-settings',{method:'PUT',headers:{Cookie:studentCookie,'Content-Type':'application/json'},body:JSON.stringify({student_id:studentId,active_roadmap:'frontend',weekly_minutes:120,focus:{}})});assert.equal(saved.status,200);
 const other=await google('other@test.invalid','other-subject'),cookie=other.r.headers.getSetCookie().find(x=>x.startsWith('cm_student='))!.split(';')[0];
 const state=await call('/api/student/learning',undefined,cookie);assert.equal(state.body.settings.active_roadmap,'');
 const stale=await fetch(base+'/api/student/learning-settings',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({student_id:studentId,active_roadmap:'frontend',weekly_minutes:120,focus:{}})});assert.equal(stale.status,409);
});
test('TOTP matches RFC 6238 vectors and production refuses incomplete configuration',()=>{
 const rfcSecret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
 assert.equal(totp(rfcSecret,1,8),'94287082');assert.equal(totp(rfcSecret,Math.floor(1111111109/30),8),'07081804');
 const check=spawnSync(process.execPath,['--import',path.join(root,'node_modules/tsx/dist/loader.mjs'),path.join(root,'server.ts')],{cwd:tmp,env:{PATH:process.env.PATH,NODE_ENV:'production'},encoding:'utf8',timeout:10000});
 assert.notEqual(check.status,0);assert.match(check.stderr,/Production configuration incomplete/);
});
