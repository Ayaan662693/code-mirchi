import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {learningPaths,roadmapSummary,weeklyTasks,progressKey,degreePath} from '../roadmap-catalog.js';
const cwd=process.cwd(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mirchi-roadmaps-'));process.chdir(tmp);
const db=await import('../server/db.js');
const {installRoadmaps,getRoadmapCatalog}=await import('../server/roadmaps.js');
const {sameOrigin,installWorkspace}=await import('../server/workspace.js');
const d=db.getDb(),a=db.createStudent('a@roadmap.test','A','hash','salt'),b=db.createStudent('b@roadmap.test','B','hash','salt');
d.prepare("INSERT INTO degrees(id,name,full_title,description,icon,duration_years,semesters_count) VALUES('test_degree','Test degree','Test','A test curriculum','',4,8)").run();
d.prepare("INSERT INTO roadmap_semesters(id,degree_id,semester_number,year,title,focus_areas,academic_core,industry_prep,milestone) VALUES('sem','test_degree',1,1,'Foundations','[\"Git\"]','Computing','Build','Ship a project')").run();
d.prepare("INSERT INTO roadmap_tasks(id,semester_id,task_order,task_text,category) VALUES('legacy-task','sem',1,'Learn Git','Code')").run();
const app=express();app.use('/api',sameOrigin);app.use(express.json());
installWorkspace(app,{currentStudent:req=>db.getStudentPublic(String(req.headers['x-test-student']||'')),startStudentSession:()=>{},requireAdmin:(_req,res)=>{res.status(401).end();},rateLimit:()=>((_req,_res,next)=>next()),adminKey:'test-only'});
installRoadmaps(app,{currentStudent:req=>db.getStudentPublic(String(req.headers['x-test-student']||'')),rateLimit:()=>((_req,_res,next)=>next())});
let server:any,base:string;
before(async()=>{server=await new Promise<any>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});base='http://127.0.0.1:'+server.address().port;});
after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));d.close();process.chdir(cwd);fs.rmSync(tmp,{recursive:true,force:true});});
const call=async(route:string,id='',method='GET',body?:any)=>{const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json',...(id?{'x-test-student':id}:{})},body:body?JSON.stringify({student_id:id,...body}):undefined});return {status:r.status,data:await r.json()};};
const update=(pathId:string,node:string,id:string,status:string)=>call(`/api/student/learning/${pathId}/nodes/${node}`,id,'PUT',{status});

test('catalog has unique stable IDs, safe resources, valid acyclic prerequisites, and complete content',()=>{
  const maps=getRoadmapCatalog();assert.equal(maps.length,15);assert.equal(new Set(maps.map(p=>p.id)).size,maps.length);
  for(const map of maps){const seen=new Set();for(const n of map.nodes){assert.ok(!seen.has(n.id));for(const dep of n.prerequisites)assert.ok(seen.has(dep),`${map.id}/${n.id}: unknown or forward dependency ${dep}`);seen.add(n.id);assert.ok(n.title&&n.description&&n.exercise&&n.criteria&&n.resources.length);assert.ok(n.minutes>0);for(const r of n.resources)assert.equal(new URL(r.url).protocol,'https:');}}
});
test('next steps respect prerequisites; skipped topics do not inflate completion; optional branches do not block core',()=>{
  const p=learningPaths[0],progress:any={};assert.equal(roadmapSummary(p,progress).next.id,'web');
  progress[progressKey(p.id,'web')]={status:'skipped'};assert.equal(roadmapSummary(p,progress).percent,0);assert.equal(roadmapSummary(p,progress).next.id,'html');
  for(const n of p.nodes.filter(n=>!n.optional))progress[progressKey(p.id,n.id)]={status:'completed'};
  assert.equal(roadmapSummary(p,progress).percent,100);assert.equal(roadmapSummary(p,progress).next.id,'typescript');
  const week=weeklyTasks(p,{},30,['html','css','javascript']);assert.equal(week.length,1);assert.equal(week[0].allocated,30);
  assert.ok(weeklyTasks(p,{},1200,['html','css','javascript']).length<=3);
});
test('anonymous mutations and stale account submissions are rejected',async()=>{
  assert.equal((await call('/api/student/learning')).status,401);
  assert.equal((await update('frontend','web','','completed')).status,401);
  assert.equal((await call('/api/student/learning/frontend/nodes/web',b.id,'PUT',{student_id:a.id,status:'completed'})).status,409);
});
test('saved node status persists, isolates accounts, and rejects invalid nodes or status',async()=>{
  for(const status of ['learning','completed','skipped','not_started']){
    assert.equal((await update('frontend','web',a.id,status)).status,200);
    assert.equal((await call('/api/student/learning',a.id)).data.progress['frontend/web'].status,status);
  }
  assert.deepEqual((await call('/api/student/learning',b.id)).data.progress,{});
  assert.equal((await update('frontend','missing',a.id,'completed')).status,404);
  assert.equal((await update('frontend','web',a.id,'invalid')).status,400);
  assert.equal((await update('frontend','web',a.id,'__proto__')).status,400);
});
test('degree progress migrates non-destructively and old and new views stay in sync',async()=>{
  db.setStudentTaskProgress(a.id,'legacy-task',true);
  assert.equal((await call('/api/student/learning',a.id)).data.progress['degree-test_degree/legacy-task'].status,'completed');
  assert.equal((await update('degree-test_degree','legacy-task',a.id,'learning')).status,200);
  assert.equal(db.getStudentProgress(a.id)['legacy-task'],false);
  assert.equal((await update('degree-test_degree','legacy-task',a.id,'completed')).status,200);
  assert.equal(db.getStudentProgress(a.id)['legacy-task'],true);
  db.setStudentTaskProgress(a.id,'legacy-task',false);
  assert.equal((await call('/api/student/learning',a.id)).data.progress['degree-test_degree/legacy-task'].status,'not_started');
});
test('weekly preferences validate topics, limits, budgets and isolate accounts',async()=>{
  const settings={active_roadmap:'frontend',weekly_minutes:180,focus:{frontend:['html','css']}};
  assert.equal((await call('/api/student/learning-settings',a.id,'PUT',settings)).status,200);
  assert.deepEqual((await call('/api/student/learning',a.id)).data.settings,settings);
  assert.equal((await call('/api/student/learning',b.id)).data.settings.active_roadmap,'');
  for(const patch of [{weekly_minutes:-10},{weekly_minutes:NaN},{active_roadmap:'missing'},{focus:{frontend:['missing']}},{focus:{frontend:['web','web']}},{focus:{frontend:['web','html','css','javascript']}}])assert.equal((await call('/api/student/learning-settings',a.id,'PUT',{...settings,...patch})).status,400);
});
test('reports reach admin queue with a validated roadmap/topic reference',async()=>{
  assert.equal((await call('/api/student/roadmap-reports',a.id,'POST',{roadmap_id:'frontend',node_id:'missing',reason:'Broken resource'})).status,400);
  const report=await call('/api/student/roadmap-reports',a.id,'POST',{roadmap_id:'frontend',node_id:'html',reason:'Broken resource',details:'Test report'});assert.equal(report.status,201);
  const row:any=d.prepare('SELECT * FROM listing_reports WHERE id=?').get(report.data.report_id);assert.equal(row.listing_kind,'roadmap');assert.equal(row.listing_id,'frontend/html');assert.equal(row.status,'open');
});
test('account export includes learning data and deletion cascades without affecting other students',async()=>{
  const c=db.createStudent('c@roadmap.test','C','hash','salt');await update('frontend','web',c.id,'learning');
  await call('/api/student/learning-settings',c.id,'PUT',{active_roadmap:'frontend',weekly_minutes:60,focus:{}});
  const exported=db.getStudentDataExport(c.id);assert.equal(exported.learning_progress.length,1);assert.equal(exported.learning_settings.weekly_minutes,60);
  db.deleteStudentAccount(c.id);assert.equal((d.prepare('SELECT COUNT(*) AS n FROM student_roadmap_nodes WHERE student_id=?').get(c.id) as any).n,0);
  assert.equal((d.prepare('SELECT COUNT(*) AS n FROM student_roadmap_settings WHERE student_id=?').get(c.id) as any).n,0);
  assert.ok(db.getStudentPublic(a.id));
});
