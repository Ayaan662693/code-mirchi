import type { Express, Request, Response, RequestHandler } from 'express';
import * as db from './db.js';
import { defaultRoadmaps } from '../roadmaps_data.js';
import { learningPaths, degreePath, progressKey, statusLabels } from '../roadmap-catalog.js';

export function getRoadmapCatalog(): any[] {
  const degrees=db.getDegrees();
  const degreeMaps=Object.values(defaultRoadmaps).map((fallback:any)=>{const data=degrees.some(d=>d.id===fallback.degree.id)?db.getDegreeRoadmap(fallback.degree.id):fallback;return degreePath(data.semesters?.length?data:fallback);});
  const extras=degrees.filter(d=>!defaultRoadmaps[d.id]).map(d=>degreePath(db.getDegreeRoadmap(d.id))).filter(Boolean);
  return [...learningPaths,...degreeMaps,...extras];
}
export function getLearningState(studentId:string){
  const d=db.getDb();
  const rows=d.prepare('SELECT roadmap_id,node_id,status,updated_at FROM student_roadmap_nodes WHERE student_id=?').all(studentId) as any[];
  const progress=Object.fromEntries(rows.map(r=>[progressKey(r.roadmap_id,r.node_id),{status:r.status,updated_at:r.updated_at}]));
  const legacy=db.getStudentProgress(studentId);
  for(const map of getRoadmapCatalog().filter(p=>p.degreeId))for(const node of map.nodes){
    const key=progressKey(map.id,node.id);
    // Existing semester completion remains authoritative, including edits from the old checklist.
    if(legacy[node.id]) progress[key]={...progress[key],status:'completed'};
    else if(progress[key]?.status==='completed') progress[key]={...progress[key],status:'not_started'};
  }
  const row=d.prepare('SELECT active_roadmap,weekly_minutes,focus_json FROM student_roadmap_settings WHERE student_id=?').get(studentId) as any;
  const settings=row?{active_roadmap:row.active_roadmap,weekly_minutes:row.weekly_minutes,focus:JSON.parse(row.focus_json)}:{active_roadmap:'',weekly_minutes:db.getStudentProfile(studentId)?.weekly_minutes||300,focus:{}};
  return {progress,settings};
}
export function installRoadmaps(app:Express,options:{currentStudent:(req:Request)=>db.StudentPublic|null,rateLimit:(n:number,s:number)=>RequestHandler}){
  const auth:RequestHandler=(req,res,next)=>{const student=options.currentStudent(req);if(!student){res.status(401).json({error:'Sign in to save your learning progress.'});return;}
    if(req.method!=='GET'&&req.body?.student_id!==student.id){res.status(409).json({error:'Your account changed. Reload before saving.'});return;}
    res.locals.student=student;next();};
  app.get('/api/learning-paths',(_req,res)=>res.json({version:1,paths:getRoadmapCatalog()}));
  app.get('/api/student/learning',auth,(_req,res)=>res.json(getLearningState(res.locals.student.id)));
  app.put('/api/student/learning/:roadmapId/nodes/:nodeId',options.rateLimit(120,60),auth,(req,res)=>{
    const map=getRoadmapCatalog().find(p=>p.id===req.params.roadmapId),node=map?.nodes.find((n:any)=>n.id===req.params.nodeId),status=req.body?.status;
    if(!node){res.status(404).json({error:'This roadmap topic does not exist.'});return;}
    if(!Object.hasOwn(statusLabels,status)){res.status(400).json({error:'Choose a valid learning status.'});return;}
    const d=db.getDb(),studentId=res.locals.student.id;
    d.exec('BEGIN');try{
      d.prepare(`INSERT INTO student_roadmap_nodes(student_id,roadmap_id,node_id,status) VALUES(?,?,?,?) ON CONFLICT(student_id,roadmap_id,node_id) DO UPDATE SET status=excluded.status,updated_at=CURRENT_TIMESTAMP`).run(studentId,map.id,node.id,status);
      if(node.legacyTaskId)db.setStudentTaskProgress(studentId,node.id,status==='completed');
      d.exec('COMMIT');
    }catch(e){d.exec('ROLLBACK');throw e;}
    res.json({node_id:node.id,status});
  });
  app.put('/api/student/learning-settings',options.rateLimit(60,60),auth,(req,res)=>{
    const paths=getRoadmapCatalog(),active=req.body?.active_roadmap,minutes=req.body?.weekly_minutes,focus=req.body?.focus;
    if(!paths.some(p=>p.id===active)||!Number.isInteger(minutes)||minutes<30||minutes>1200||!focus||typeof focus!=='object'||Array.isArray(focus)){
      res.status(400).json({error:'Choose a roadmap and a weekly budget between 30 and 1200 minutes.'});return;
    }
    const safeFocus:Record<string,string[]>={};
    for(const [id,ids] of Object.entries(focus)){
      const map=paths.find(p=>p.id===id);
      if(!map||!Array.isArray(ids)||ids.length>3||ids.some(nodeId=>!map.nodes.some((n:any)=>n.id===nodeId))||new Set(ids).size!==ids.length){res.status(400).json({error:'Choose up to three unique topics from each roadmap.'});return;}
      safeFocus[id]=ids;
    }
    db.getDb().prepare(`INSERT INTO student_roadmap_settings(student_id,active_roadmap,weekly_minutes,focus_json) VALUES(?,?,?,?) ON CONFLICT(student_id) DO UPDATE SET active_roadmap=excluded.active_roadmap,weekly_minutes=excluded.weekly_minutes,focus_json=excluded.focus_json`).run(res.locals.student.id,active,minutes,JSON.stringify(safeFocus));
    res.json({settings:{active_roadmap:active,weekly_minutes:minutes,focus:safeFocus}});
  });
  app.post('/api/student/roadmap-reports',options.rateLimit(8,60),auth,(req,res)=>{
    const map=getRoadmapCatalog().find(p=>p.id===req.body?.roadmap_id),node=map?.nodes.find((n:any)=>n.id===req.body?.node_id);
    const reason=req.body?.reason,details=String(req.body?.details||'').trim();
    if(!node||!['Broken resource','Outdated guidance','Unclear explanation','Other'].includes(reason)||details.length>500){res.status(400).json({error:'Choose a topic, a report reason, and at most 500 characters.'});return;}
    const id=db.reportListing('roadmap',`${map.id}/${node.id}`,reason,details);res.status(201).json({report_id:id});
  });
}
