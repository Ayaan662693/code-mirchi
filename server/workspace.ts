import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import * as db from './db.js';
import {constantEqual, consumeAdminCode, adminFingerprint, secureCookie} from './security.js';

const hash = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const cookie = (req: Request, name: string) => String(req.headers.cookie || '').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1) || '';
function setCookie(req: Request, res: Response, name: string, value: string, seconds: number) {
  res.append('Set-Cookie', `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${seconds}${secureCookie(req)?'; Secure':''}`);
}
export function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
  const expected = process.env.PUBLIC_ORIGIN || `${req.protocol}://${req.get('host')}`;
  if ((req.headers.origin && req.headers.origin !== expected) || req.headers['sec-fetch-site'] === 'cross-site') {
    res.status(403).json({error:'Please submit this request from Code Mirchi.'}); return;
  }
  next();
}
function schema() {
  db.getDb().exec(`
    CREATE TABLE IF NOT EXISTS auth_identities (
      provider TEXT NOT NULL, subject TEXT NOT NULL, student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      label TEXT NOT NULL, PRIMARY KEY(provider,subject), UNIQUE(student_id,provider));
    CREATE TABLE IF NOT EXISTS auth_challenges (
      hash TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS admin_sessions (
      hash TEXT PRIMARY KEY, key_fingerprint TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_throttles (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS student_calendar (
      id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      title TEXT NOT NULL, date TEXT NOT NULL, category TEXT NOT NULL, url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '', reminder_days INTEGER NOT NULL DEFAULT -1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS student_completed_projects (
      id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      tracker_id TEXT, title TEXT NOT NULL, description TEXT NOT NULL, skills TEXT NOT NULL DEFAULT '',
      github_url TEXT NOT NULL DEFAULT '', demo_url TEXT NOT NULL DEFAULT '', impact TEXT NOT NULL DEFAULT '',
      completed_date TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(student_id,tracker_id));
    CREATE TABLE IF NOT EXISTS student_work_drafts (
      student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
      resume_text TEXT NOT NULL DEFAULT '', portfolio_fields TEXT NOT NULL DEFAULT '{}', updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
  `);
  if(!(db.getDb().prepare('PRAGMA table_info(admin_sessions)').all() as any[]).some(c=>c.name==='mfa'))db.getDb().exec('ALTER TABLE admin_sessions ADD COLUMN mfa INTEGER NOT NULL DEFAULT 0');
}
export function hasAdminSession(req: Request, key: string): boolean {
  const t = cookie(req,'cm_admin');
  if(!t||!process.env.ADMIN_TOTP_SECRET) return false;
  return Boolean(db.getDb().prepare('SELECT 1 FROM admin_sessions WHERE hash=? AND key_fingerprint=? AND mfa=1 AND expires_at>?').get(hash(t),adminFingerprint(key),Date.now()));
}
const trim = (s: unknown, max=200) => String(s || '').trim().slice(0,max);
export function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
function safeUrl(value: unknown): string {
  const s=trim(value,1000); if(!s)return '';
  const u=new URL(s); if(u.protocol!=='https:')throw new Error('Links must start with https://.'); return u.href;
}
export function calendarItems(studentId:string): any[] {
  const d=db.getDb();
  const custom=d.prepare('SELECT * FROM student_calendar WHERE student_id=?').all(studentId) as any[];
  const tasks=(d.prepare("SELECT id,title,due_date AS date,kind AS category,notes FROM student_tracker_items WHERE student_id=? AND due_date IS NOT NULL AND status!='Completed'").all(studentId) as any[]).map(x=>({...x,id:'task:'+x.id,source:'task',url:'',reminder_days:-1}));
  const events=(d.prepare("SELECT e.id,e.name AS title,e.start_date AS date,e.url FROM events e JOIN student_saved_items s ON s.item_id=e.id AND s.kind='event' WHERE s.student_id=?").all(studentId) as any[]).map(x=>({...x,id:'event:'+x.id,category:'hackathon',source:'saved',notes:'Event start date. Check the official page for registration deadlines.',reminder_days:-1}));
  const opportunities=(d.prepare("SELECT o.id,o.company || ' · ' || o.role_title AS title,o.deadline AS date,o.apply_url AS url FROM opportunities o JOIN student_saved_items s ON s.item_id=o.id AND s.kind='opportunity' WHERE s.student_id=? AND o.deadline IS NOT NULL").all(studentId) as any[]).map(x=>({...x,id:'opportunity:'+x.id,category:'application',source:'saved',notes:'Application deadline from the saved listing.',reminder_days:-1}));
  return [...custom.map(x=>({...x,source:'personal'})),...tasks,...events,...opportunities].filter(x=>validDate(x.date)).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
}
const icsEscape=(s:unknown)=>String(s||'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
export function calendarICS(items:any[]):string {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Code Mirchi//Student Calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
  for(const x of items){
    const end=new Date(x.date+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+1);
    lines.push('BEGIN:VEVENT',`UID:${hash(x.id)}@codemirchi`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')}`,`DTSTART;VALUE=DATE:${x.date.replaceAll('-','')}`,`DTEND;VALUE=DATE:${end.toISOString().slice(0,10).replaceAll('-','')}`,`SUMMARY:${icsEscape(x.title)}`,`DESCRIPTION:${icsEscape(x.notes)}`);
    if(x.url)lines.push(`URL:${icsEscape(x.url)}`);
    if(x.reminder_days>=0)lines.push('BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${icsEscape(x.title)}`,`TRIGGER:-P${x.reminder_days}D`,'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  // RFC 5545 folds by UTF-8 octets, never in the middle of a code point.
  return lines.map(line=>{let out='',length=0;for(const c of line){const n=Buffer.byteLength(c);if(length+n>74){out+='\r\n ';length=1;}out+=c;length+=n;}return out;}).join('\r\n')+'\r\n';
}

interface Dependencies {
 currentStudent:(req:Request)=>db.StudentPublic|null;
 startStudentSession:(s:db.StudentPublic,req:Request,res:Response)=>void;
 requireAdmin:(req:Request,res:Response,next:NextFunction)=>void;
 rateLimit:(max:number,seconds:number)=>(req:Request,res:Response,next:NextFunction)=>void;
 adminKey:string;
}
export function installWorkspace(app:Express, deps:Dependencies) {
  schema();
  const {currentStudent,startStudentSession,requireAdmin,rateLimit,adminKey}=deps;
  const d=db.getDb();
  const studentOnly=(req:Request,res:Response,next:NextFunction)=>{const s=currentStudent(req);if(!s){res.status(401).json({error:'Sign in to use your private workspace.'});return;}res.locals.student=s;next();};
  const googleReady=()=>Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.PUBLIC_ORIGIN);
  const asyncRoute=(fn:(req:Request,res:Response)=>Promise<void>)=>(req:Request,res:Response,next:NextFunction)=>{fn(req,res).catch(next);};
  function identity(subject:string,email:string,name:string,hostedDomain?:string):db.StudentPublic {
    // Only reached after signature, issuer, audience, nonce and email_verified checks.
    // Password/phone login is disabled. Matching verified Google email safely claims
    // an existing password account, preserving its data and revoking legacy sessions.
    d.exec('BEGIN IMMEDIATE');
    try{
      const known=d.prepare("SELECT student_id FROM auth_identities WHERE provider='google' AND subject=?").get(subject) as any;
      let student=known?db.getStudentPublic(known.student_id):db.getStudentByEmail(email);
      if(student&&student.email.toLowerCase()!==email)throw new Error('Google email changed. Contact the administrator.');
      // Third-party mailbox ownership can change after Google initially verifies it.
      if(student&&!known&&!email.endsWith('@gmail.com')&&!(typeof hostedDomain==='string'&&hostedDomain.trim()))throw new Error('Account migration requires verified mailbox ownership.');
      if(student&&!known&&d.prepare("SELECT 1 FROM auth_identities WHERE provider='google' AND student_id=?").get(student.id))throw new Error('This account is connected to another Google identity.');
      if(!student){
        // createStudent owns a transaction, so complete this transaction first.
        d.exec('COMMIT');student=db.createStudent(email,name||'Student','!external','');d.exec('BEGIN IMMEDIATE');
      }
      if(!known){
        d.prepare("INSERT INTO auth_identities(provider,subject,student_id,label) VALUES('google',?,?,?)").run(subject,student.id,email);
        d.prepare('DELETE FROM student_sessions WHERE student_id=?').run(student.id);
      }
      d.prepare("UPDATE students SET email_verified_at=COALESCE(email_verified_at,CURRENT_TIMESTAMP),password_hash='!external',password_salt='' WHERE id=?").run(student.id);
      d.exec('COMMIT');return db.getStudentPublic(student.id)!;
    }catch(error){if(d.isTransaction)d.exec('ROLLBACK');throw error;}
  }
  app.get('/api/auth/providers',(_req,res)=>res.json({google:googleReady(),phone:false,email:false,admin:Boolean(process.env.ADMIN_API_KEY&&process.env.ADMIN_TOTP_SECRET)}));
  app.post(['/api/auth/phone/start','/api/auth/phone/check'],(_req,res)=>res.status(410).json({error:'Use Continue with Google. Phone sign-in is disabled.'}));
  app.get('/api/auth/methods',studentOnly,(req,res)=>{
    const s=res.locals.student;
    res.json({password:false,identities:d.prepare('SELECT provider,label FROM auth_identities WHERE student_id=?').all(s.id)});
  });
  app.get('/api/auth/google/start',rateLimit(15,60),(req,res)=>{
    if(!googleReady()){res.redirect('/?auth_error=google_unavailable');return;}
    const state=token(),nonce=token(),verifier=token(),binding=token();
    const linkId=req.query.link==='1'?currentStudent(req)?.id:null;
    if(req.query.link==='1'&&!linkId){res.redirect('/?auth_error=signin_first');return;}
    d.prepare('DELETE FROM auth_challenges WHERE expires_at<?').run(Date.now());
    d.prepare('INSERT INTO auth_challenges VALUES(?,?,?,?)').run(hash(state),'google',JSON.stringify({nonce,verifier,binding:hash(binding),linkId:linkId||null}),Date.now()+600000);
    setCookie(req,res,'cm_oauth',binding,600);
    const params=new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID!,redirect_uri:process.env.PUBLIC_ORIGIN!+'/api/auth/google/callback',response_type:'code',scope:'openid email profile',state,nonce,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'});
    res.redirect('https://accounts.google.com/o/oauth2/v2/auth?'+params);
  });
  app.get('/api/auth/google/callback',rateLimit(20,60),asyncRoute(async(req,res)=>{
    const row=d.prepare("SELECT * FROM auth_challenges WHERE hash=? AND kind='google' AND expires_at>?").get(hash(trim(req.query.state,200)),Date.now()) as any;
    if(!row){res.redirect('/?auth_error=expired');return;}
    const data=JSON.parse(row.data);
    if(data.binding!==hash(cookie(req,'cm_oauth'))){res.redirect('/?auth_error=expired');return;}
    d.prepare('DELETE FROM auth_challenges WHERE hash=?').run(row.hash);setCookie(req,res,'cm_oauth','',0);
    if(data.linkId&&currentStudent(req)?.id!==data.linkId){res.redirect('/?auth_error=signin_first');return;}
    if(req.query.error){res.redirect('/?auth_error=cancelled');return;}
    try{
      const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:trim(req.query.code,4096),client_id:process.env.GOOGLE_CLIENT_ID!,client_secret:process.env.GOOGLE_CLIENT_SECRET!,redirect_uri:process.env.PUBLIC_ORIGIN!+'/api/auth/google/callback',grant_type:'authorization_code',code_verifier:data.verifier}),signal:AbortSignal.timeout(10000)});
      const result:any=await response.json();if(!response.ok||!result.id_token)throw new Error('provider');
      const claims=await verifyGoogleToken(result.id_token,process.env.GOOGLE_CLIENT_ID!,data.nonce);
      const s=identity(claims.sub,claims.email.toLowerCase(),trim(claims.name,60)||'Student',claims.hd);
      startStudentSession(s,req,res);res.redirect('/?auth_success=google');
    }catch(error){const msg=String((error as Error).message);res.redirect('/?auth_error='+ (msg.startsWith('Sign in with')?'existing_account':msg.includes('another account')?'already_linked':'google_failed'));}
  }));
  app.post('/api/auth/admin/login',rateLimit(5,600),(req,res)=>{
    if(!process.env.ADMIN_API_KEY||!process.env.ADMIN_TOTP_SECRET){res.status(503).json({error:'Administrator access needs authenticator setup on the server.'});return;}
    const supplied=trim(req.body?.key,512);
    if(!constantEqual(supplied,adminKey)||!consumeAdminCode(req.body?.code)){res.status(401).json({error:'The access key or authenticator code is incorrect, expired, or already used.'});return;}
    const t=token();d.prepare('DELETE FROM admin_sessions WHERE expires_at<? OR hash=? OR mfa=0').run(Date.now(),hash(cookie(req,'cm_admin')));
    d.prepare('INSERT INTO admin_sessions(hash,key_fingerprint,expires_at,mfa) VALUES(?,?,?,1)').run(hash(t),adminFingerprint(adminKey),Date.now()+3600000);
    setCookie(req,res,'cm_admin',t,3600);res.json({authenticated:true});
  });
  app.get('/api/auth/admin/me',(req,res)=>res.json({authenticated:hasAdminSession(req,adminKey)}));
  app.post('/api/auth/admin/logout',(req,res)=>{d.prepare('DELETE FROM admin_sessions WHERE hash=?').run(hash(cookie(req,'cm_admin')));setCookie(req,res,'cm_admin','',0);res.json({success:true});});
  app.get('/api/admin/overview',requireAdmin,(_req,res)=>{
    const count=(sql:string)=>(d.prepare(sql).get() as any).n;
    res.json({students:count('SELECT COUNT(*) n FROM students'),open_listing_reports:count("SELECT COUNT(*) n FROM listing_reports WHERE status='open'"),open_safety_reports:count("SELECT COUNT(*) n FROM student_safety_reports WHERE status='open'"),completed_projects:count('SELECT COUNT(*) n FROM student_completed_projects'),providers:{google:googleReady(),phone:false},listings:[...(d.prepare("SELECT id,name AS title,'event' AS kind,url AS source_url,last_verified_at,end_date AS deadline FROM events ORDER BY start_date DESC LIMIT 100").all()),...(d.prepare("SELECT id,company || ' · ' || role_title AS title,'opportunity' AS kind,apply_url AS source_url,last_verified_at,deadline FROM opportunities ORDER BY created_at DESC LIMIT 100").all())]});
  });
  app.get('/api/student/calendar',studentOnly,(_req,res)=>res.json({items:calendarItems(res.locals.student.id)}));
  app.get('/api/student/calendar.ics',studentOnly,(req,res)=>{
    let items=calendarItems(res.locals.student.id);if(req.query.id)items=items.filter(x=>x.id===req.query.id);
    res.type('text/calendar').setHeader('Content-Disposition','attachment; filename="code-mirchi-calendar.ics"');res.send(calendarICS(items));
  });
  app.post('/api/student/calendar',studentOnly,(req,res)=>{
    const title=trim(req.body?.title,140),date=trim(req.body?.date,10),category=trim(req.body?.category,30),notes=trim(req.body?.notes,1000),reminder=Number(req.body?.reminder_days??-1);
    if(!title||!validDate(date)||!['personal','contest','hackathon','application','project','interview','resume'].includes(category)||![-1,0,1,3,7].includes(reminder)){res.status(400).json({error:'Add a title, valid date, category, and reminder choice.'});return;}
    try{const id=crypto.randomUUID();d.prepare('INSERT INTO student_calendar(id,student_id,title,date,category,url,notes,reminder_days) VALUES(?,?,?,?,?,?,?,?)').run(id,res.locals.student.id,title,date,category,safeUrl(req.body?.url),notes,reminder);res.status(201).json({id});}catch{res.status(400).json({error:'Use a valid https:// link or leave it empty.'});}
  });
  app.delete('/api/student/calendar/:id',studentOnly,(req,res)=>{
    const changed=d.prepare('DELETE FROM student_calendar WHERE id=? AND student_id=?').run(String(req.params.id),res.locals.student.id).changes;
    res.status(changed?200:404).json(changed?{success:true}:{error:'Calendar item not found.'});
  });
  app.patch('/api/student/tracker/:id',studentOnly,(req,res)=>{
    const status=trim(req.body?.status,40);if(!['Planned','In progress','Completed'].includes(status)){res.status(400).json({error:'Choose a valid progress status.'});return;}
    const changed=d.prepare('UPDATE student_tracker_items SET status=? WHERE id=? AND student_id=?').run(status,String(req.params.id),res.locals.student.id).changes;
    res.status(changed?200:404).json(changed?{items:db.listStudentTrackerItems(res.locals.student.id)}:{error:'Task not found.'});
  });
  app.get('/api/student/completed-projects',studentOnly,(_req,res)=>res.json({projects:d.prepare('SELECT * FROM student_completed_projects WHERE student_id=? ORDER BY completed_date DESC,updated_at DESC').all(res.locals.student.id)}));
  app.post('/api/student/completed-projects',studentOnly,(req,res)=>{
    const s=res.locals.student.id,title=trim(req.body?.title,140),description=trim(req.body?.description,1500),skills=trim(req.body?.skills,400),impact=trim(req.body?.impact,500),date=trim(req.body?.completed_date,10),trackerId=trim(req.body?.tracker_id,100)||null;
    if(!title||!description||!validDate(date)){res.status(400).json({error:'Add your project title, description, and a valid completion date.'});return;}
    if(trackerId&&!d.prepare("SELECT 1 FROM student_tracker_items WHERE id=? AND student_id=? AND kind='project'").get(trackerId,s)){res.status(404).json({error:'Project tracker item not found.'});return;}
    try{
      const github=safeUrl(req.body?.github_url),demo=safeUrl(req.body?.demo_url),requestedId=trim(req.body?.id,100);
      const existing=requestedId?d.prepare('SELECT id FROM student_completed_projects WHERE id=? AND student_id=?').get(requestedId,s) as any:trackerId?d.prepare('SELECT id FROM student_completed_projects WHERE tracker_id=? AND student_id=?').get(trackerId,s) as any:null;
      if(requestedId&&!existing){res.status(404).json({error:'Completed project not found.'});return;}
      const id=existing?.id||crypto.randomUUID();
      d.prepare(`INSERT INTO student_completed_projects(id,student_id,tracker_id,title,description,skills,github_url,demo_url,impact,completed_date) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,skills=excluded.skills,github_url=excluded.github_url,demo_url=excluded.demo_url,impact=excluded.impact,completed_date=excluded.completed_date,updated_at=CURRENT_TIMESTAMP`).run(id,s,trackerId,title,description,skills,github,demo,impact,date);
      if(trackerId)d.prepare("UPDATE student_tracker_items SET status='Completed' WHERE id=? AND student_id=?").run(trackerId,s);
      res.status(existing?200:201).json({id});
    }catch{res.status(400).json({error:'Check your project links. They must use https://.'});}
  });
  app.get('/api/student/work-drafts',studentOnly,(_req,res)=>{
    const row=d.prepare('SELECT resume_text,portfolio_fields FROM student_work_drafts WHERE student_id=?').get(res.locals.student.id) as any;
    res.json(row?{resume_text:row.resume_text,portfolio_fields:JSON.parse(row.portfolio_fields)}:{resume_text:'',portfolio_fields:{}});
  });
  app.put('/api/student/work-drafts',studentOnly,(req,res)=>{
    const old=d.prepare('SELECT resume_text,portfolio_fields FROM student_work_drafts WHERE student_id=?').get(res.locals.student.id) as any;
    const fields=req.body?.portfolio_fields;
    if(fields!==undefined&&(!fields||typeof fields!=='object'||Array.isArray(fields))){res.status(400).json({error:'Invalid portfolio draft.'});return;}
    const allowed=/^(pf(Name|Role|Location|Available|Tagline|Github|Linkedin|Twitter|Email|Website|Langs|Frameworks|Databases|Devops|College|Degree|Batch|Cgpa|Highlight)|proj(Title|Stack|Desc|Live|Repo|Metric)[12])$/;
    const cleaned=fields?Object.fromEntries(Object.entries(fields).filter(([key])=>allowed.test(key)).map(([key,value])=>[key,trim(value,2000)])):JSON.parse(old?.portfolio_fields||'{}');
    d.prepare('INSERT INTO student_work_drafts(student_id,resume_text,portfolio_fields) VALUES(?,?,?) ON CONFLICT(student_id) DO UPDATE SET resume_text=excluded.resume_text,portfolio_fields=excluded.portfolio_fields,updated_at=CURRENT_TIMESTAMP').run(res.locals.student.id,req.body?.resume_text===undefined?(old?.resume_text||''):trim(req.body.resume_text,80000),JSON.stringify(cleaned));res.json({saved:true});
  });
}

let googleKeys:{keys:any[],expires:number}|null=null;
export async function verifyGoogleToken(jwt:string,audience:string,nonce:string):Promise<any> {
  const parts=jwt.split('.');if(parts.length!==3)throw new Error('Invalid Google token.');
  const header=JSON.parse(Buffer.from(parts[0],'base64url').toString());
  if(header.alg!=='RS256'||!header.kid)throw new Error('Invalid Google algorithm.');
  if(!googleKeys||googleKeys.expires<Date.now()||!googleKeys.keys.some(k=>k.kid===header.kid)){
    const r=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('Google verification unavailable.');
    const json:any=await r.json();googleKeys={keys:json.keys,expires:Date.now()+3600000};
  }
  const jwk=googleKeys.keys.find(k=>k.kid===header.kid);if(!jwk)throw new Error('Unknown Google key.');
  const valid=crypto.verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),crypto.createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url'));
  const c=JSON.parse(Buffer.from(parts[1],'base64url').toString()),now=Date.now()/1000;
  if(!valid||!['accounts.google.com','https://accounts.google.com'].includes(c.iss)||c.aud!==audience||!Number.isFinite(c.exp)||c.exp<=now||!Number.isFinite(c.iat)||c.iat>now+60||c.nonce!==nonce||c.email_verified!==true||typeof c.sub!=='string'||!c.sub||typeof c.email!=='string')throw new Error('Invalid Google identity.');
  return c;
}
