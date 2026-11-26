import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as db from './server/db.js';
import * as backup from './server/backup.js';
import { installRoadmaps } from './server/roadmaps.js';
import { installWorkspace, hasAdminSession, sameOrigin } from './server/workspace.js';

// Load .env if present (Node does not do this by itself, so ADMIN_API_KEY in .env was silently ignored)
try {
  process.loadEnvFile(path.resolve(process.cwd(), '.env'));
} catch {
  // no .env file - fine, real environment variables are used
}

const app = express();
// Hosts like Render/Railway/Fly inject PORT; hardcoding 3000 breaks their health checks
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

// Number of reverse proxies in front of the app (Render/Railway = 1, Cloudflare + host = 2, none = 0).
// Needed so req.ip is the real client and X-Forwarded-For cannot be spoofed to dodge rate limits.
const TRUST_PROXY = process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : 1;
app.set('trust proxy', TRUST_PROXY);

// No hardcoded fallback key: if unset, use a random one for this run so nobody can guess it.
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || crypto.randomBytes(24).toString('hex');
if (!process.env.ADMIN_API_KEY) {
  console.warn('⚠️  ADMIN_API_KEY is not set. Using a random key for this run (API-key admin access disabled).');
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// --- Basic Middlewares ---
app.use('/api', sameOrigin);
app.use(cors());
app.use('/api/auth', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api/student', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api/admin', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: true }));

// --- Security Headers Middleware ---
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// --- Simple In-Memory Rate Limiter ---
interface RateLimitEntry {
  count: number;
  resetAt: number;
}
const rateLimits = new Map<string, RateLimitEntry>();

function rateLimit(maxRequests: number, windowSeconds: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    // req.ip honours 'trust proxy'; never read X-Forwarded-For directly (client-spoofable).
    // Key on the route pattern (e.g. /api/squads/:squadId/toggle), not the raw path, otherwise
    // every different :id gets its own fresh bucket and the limit can be bypassed.
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const key = `${ip}:${req.method}:${req.baseUrl}${req.route?.path ?? req.path}`;
    const now = Date.now();
    const windowMs = windowSeconds * 1000;

    let entry = rateLimits.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 1, resetAt: now + windowMs };
      rateLimits.set(key, entry);
      return next();
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      res.status(429).json({
        error: 'Too Many Requests. Please slow down.',
        retry_after_seconds: Math.ceil((entry.resetAt - now) / 1000)
      });
      return;
    }
    next();
  };
}

// Clean up expired rate limit entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateLimits.entries()) {
    if (now > v.resetAt) rateLimits.delete(k);
  }
}, 300000);

// --- Admin Auth Middleware ---
function requireAdmin(req: Request, res: Response, next: NextFunction) {
  // Header only: keys in query strings end up in access logs and browser history
  if (hasAdminSession(req, ADMIN_API_KEY)) return next();
  const providedKey = req.headers['x-admin-key'];
  if (providedKey && safeEqual(String(providedKey), ADMIN_API_KEY)) {
    return next();
  }


  res.status(401).json({ error: 'Unauthorized. Admin authorization required.' });
}

// --- Student accounts and private student data ---
const STUDENT_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
function readStudentToken(req: Request): string {
  const raw = String(req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith('cm_student='));
  return raw ? raw.slice('cm_student='.length) : '';
}
function currentStudent(req: Request): db.StudentPublic | null {
  const token = readStudentToken(req);
  if (!token) return null;
  return db.getStudentForSession(crypto.createHash('sha256').update(token).digest('hex'));
}
function setStudentSession(res: Response, req: Request, token: string, expiresAt: number): void {
  const flags = `HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.max(0, Math.floor((expiresAt-Date.now())/1000))}${req.secure ? '; Secure' : ''}`;
  res.append('Set-Cookie', `cm_student=${token}; ${flags}`);
}
function startStudentSession(student: db.StudentPublic, req: Request, res: Response): void {
  const oldToken=readStudentToken(req); if(oldToken)db.deleteStudentSession(crypto.createHash('sha256').update(oldToken).digest('hex'));
  const token=crypto.randomBytes(32).toString('base64url'), expiresAt=Date.now()+STUDENT_SESSION_MS;
  db.createStudentSession(crypto.createHash('sha256').update(token).digest('hex'),student.id,expiresAt);
  setStudentSession(res,req,token,expiresAt);
}
function passwordDigest(password:string,salt:string):string { return crypto.scryptSync(password,salt,64).toString('hex'); }
function safePasswordMatch(a:string,b:string):boolean { try { return crypto.timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex')); } catch { return false; } }
installRoadmaps(app, { currentStudent, rateLimit });
installWorkspace(app, { currentStudent, startStudentSession, requireAdmin, rateLimit, adminKey: ADMIN_API_KEY });
app.post('/api/auth/register', rateLimit(8, 60), (req:Request,res:Response) => {
  const email=String(req.body?.email||'').trim().toLowerCase();
  const name=String(req.body?.name||'').trim().slice(0,60);
  const password=String(req.body?.password||'');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254){res.status(400).json({error:'Enter a valid email address.'});return;}
  if(name.length<2){res.status(400).json({error:'Name must be at least 2 characters.'});return;}
  if(password.length<10||password.length>200){res.status(400).json({error:'Use a password between 10 and 200 characters.'});return;}
  if(db.getStudentByEmail(email)){res.status(409).json({error:'An account with this email already exists.'});return;}
  const salt=crypto.randomBytes(16).toString('hex');
  try { const student=db.createStudent(email,name,passwordDigest(password,salt),salt); startStudentSession(student,req,res); res.status(201).json({student,profile:db.getStudentProfile(student.id),progress:db.getStudentProgress(student.id)}); }
  catch { res.status(409).json({error:'Could not create account. Please try again.'}); }
});
app.post('/api/auth/login', rateLimit(12, 60), (req:Request,res:Response) => {
  const email=String(req.body?.email||'').trim().toLowerCase(), password=String(req.body?.password||'');
  const row=db.getStudentByEmail(email);
  const candidate=row?passwordDigest(password,row.password_salt):passwordDigest(password,'codemirchi-invalid-login-salt');
  if(!row||!safePasswordMatch(candidate,row.password_hash)){res.status(401).json({error:'Email or password is incorrect.'});return;}
  const student={id:row.id,email:row.email,display_name:row.display_name}; startStudentSession(student,req,res);
  res.json({student,profile:db.getStudentProfile(student.id),progress:db.getStudentProgress(student.id)});
});
app.get('/api/auth/me', (req:Request,res:Response) => {
  const student=currentStudent(req); if(!student){res.status(401).json({authenticated:false});return;}
  res.json({authenticated:true,student,profile:db.getStudentProfile(student.id),progress:db.getStudentProgress(student.id),saved:db.getStudentSavedItems(student.id),tracker:db.listStudentTrackerItems(student.id)});
});
app.post('/api/auth/logout', (req:Request,res:Response) => {
  const token=readStudentToken(req); if(token)db.deleteStudentSession(crypto.createHash('sha256').update(token).digest('hex'));
  res.setHeader('Set-Cookie','cm_student=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'); res.json({success:true});
});
app.put('/api/student/account',(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to edit your account.'});return;}
 const name=String(req.body?.display_name||'').trim().slice(0,60);if(name.length<2){res.status(400).json({error:'Name must be at least 2 characters.'});return;}
 res.json({student:db.updateStudentName(student.id,name)});
});
app.get('/api/student/settings',(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to manage privacy settings.'});return;}res.json({settings:db.getStudentSettings(student.id)});
});
app.put('/api/student/settings',(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to manage privacy settings.'});return;}
 const limit=Math.max(1,Math.min(10,Math.round(Number(req.body?.daily_join_limit)||5)));
 res.json({settings:db.updateStudentSettings(student.id,{show_public_profile:req.body?.show_public_profile===true,daily_join_limit:limit,analytics_opt_in:req.body?.analytics_opt_in===true})});
});
app.get('/api/student/export',(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to export your data.'});return;}
 res.setHeader('Content-Disposition','attachment; filename="code-mirchi-student-data.json"');res.json(db.getStudentDataExport(student.id));
});
app.delete('/api/student/account',rateLimit(5,60),(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to delete your account.'});return;}
 const password=String(req.body?.password||''),row=db.getDb().prepare('SELECT * FROM students WHERE id=?').get(student.id) as any;
 const recentExternal=row?.password_hash==='!external'&&Boolean(db.getDb().prepare("SELECT 1 FROM student_sessions WHERE token_hash=? AND created_at>=datetime('now','-5 minutes')").get(crypto.createHash('sha256').update(readStudentToken(req)).digest('hex')));
 if(!row||(!recentExternal&&!safePasswordMatch(passwordDigest(password,row.password_salt),row.password_hash))){res.status(401).json({error:row?.password_hash==='!external'?'Sign out and sign in with Google or phone again, then delete within five minutes.':'Password is incorrect.'});return;}
 if(String(req.body?.confirmation||'')!=='DELETE'){res.status(400).json({error:'Type DELETE to confirm account deletion.'});return;}
 db.deleteStudentAccount(student.id);res.setHeader('Set-Cookie','cm_student=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');res.json({success:true});
});
app.get('/api/student/blocks',(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to manage blocked accounts.'});return;}res.json({blocks:db.listStudentBlocks(student.id)});
});
app.post('/api/student/blocks/:studentId',rateLimit(20,60),(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to block an account.'});return;}
 if(!db.addStudentBlock(student.id,String(req.params.studentId))){res.status(400).json({error:'That account cannot be blocked.'});return;}res.json({success:true,blocks:db.listStudentBlocks(student.id)});
});
app.delete('/api/student/blocks/:studentId',(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to manage blocked accounts.'});return;}db.removeStudentBlock(student.id,String(req.params.studentId));res.json({success:true,blocks:db.listStudentBlocks(student.id)});
});
app.post('/api/student/safety-reports',rateLimit(8,60),(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to report a team member.'});return;}
 const reportedId=String(req.body?.student_id||'').slice(0,100),squadId=String(req.body?.squad_id||'').slice(0,100),reason=String(req.body?.reason||'').slice(0,80),details=String(req.body?.details||'').trim().slice(0,500);
 if((!reportedId&&!squadId)||!reason){res.status(400).json({error:'Choose a member or team post and a reason.'});return;}
 if(reportedId===student.id){res.status(400).json({error:'You cannot report your own account.'});return;}
 if(reportedId&&!db.getStudentPublic(reportedId)){res.status(404).json({error:'Student account not found.'});return;}
 if(squadId&&!db.getDb().prepare('SELECT 1 FROM squad_posts WHERE id=?').get(squadId)){res.status(404).json({error:'Team post not found.'});return;}
 const id=db.createStudentSafetyReport(student.id,reportedId||null,squadId||null,reason,details);res.status(201).json({success:true,report_id:id,message:'Report sent to the Code Mirchi team.'});
});
app.post('/api/student/analytics',rateLimit(120,60),(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to manage usage choices.'});return;}
 if(!db.getStudentSettings(student.id).analytics_opt_in){res.status(403).json({error:'Anonymous usage tracking is turned off.'});return;}
 const event=String(req.body?.event||''),area=String(req.body?.area||'');
 if(!['page_view','task_completed','tool_used','team_action'].includes(event)||!['home','roadmap','opportunities','projects','hackathons','teams','resources','resume','progress'].includes(area)){res.status(400).json({error:'Unsupported usage event.'});return;}
 db.recordAnonymousUsage(event,area);res.status(202).json({recorded:true});
});
app.put('/api/student/profile', (req:Request,res:Response) => {
  const student=currentStudent(req); if(!student){res.status(401).json({error:'Sign in to save your profile.'});return;}
  const data=req.body||{}, year=Math.max(1,Math.min(4,Number(data.year)||1)), semester=Math.max(1,Math.min(8,Number(data.semester)||((year-1)*2+1)));
  const degreeId=String(data.degree_id||'btech_cse').slice(0,80); if(!db.getDegrees().some(d=>d.id===degreeId)){res.status(400).json({error:'Choose one of the listed degree paths.'});return;}
  const interests=Array.isArray(data.interests)?data.interests.map((v:any)=>String(v).trim().slice(0,40)).filter(Boolean).slice(0,8):[];
  const goal=String(data.goal||'exploring').slice(0,60),weeklyMinutes=Math.max(60,Math.min(1200,Number(data.weekly_minutes)||300));
  res.json({profile:db.updateStudentProfile(student.id,{degree_id:degreeId,year,semester,interests,goal,weekly_minutes:weeklyMinutes})});
});
app.post('/api/student/progress/:taskId', (req:Request,res:Response) => {
  const student=currentStudent(req); if(!student){res.status(401).json({error:'Sign in to sync roadmap progress.'});return;}
  const taskId=String(req.params.taskId||'').slice(0,200); db.setStudentTaskProgress(student.id,taskId,Boolean(req.body?.completed));
  res.json({task_id:taskId,completed:Boolean(req.body?.completed)});
});
app.get('/api/student/saved', (req:Request,res:Response) => {
  const student=currentStudent(req); if(!student){res.status(401).json({error:'Sign in to view your saved items.'});return;}
  res.json({saved:db.getStudentSavedItems(student.id)});
});
app.post('/api/student/saved/:kind/:itemId/toggle', rateLimit(60,60), (req:Request,res:Response) => {
  const student=currentStudent(req); if(!student){res.status(401).json({error:'Sign in to save bookmarks across devices.'});return;}
  const kind=String(req.params.kind), itemId=String(req.params.itemId).slice(0,200); const saved=db.toggleStudentSavedItem(student.id,kind,itemId);
  if(saved===null){res.status(404).json({error:'Listing not found.'});return;} res.json({kind,item_id:itemId,saved});
});
app.get('/api/student/tracker', (req:Request,res:Response) => {
  const student=currentStudent(req); if(!student){res.status(401).json({error:'Sign in to view your dashboard.'});return;}
  res.json({items:db.listStudentTrackerItems(student.id)});
});
app.post('/api/student/tracker', (req:Request,res:Response) => {
  const student=currentStudent(req); if(!student){res.status(401).json({error:'Sign in to save dashboard items.'});return;}
  const data=req.body||{}, kind=String(data.kind||''), title=String(data.title||'').trim().slice(0,140), status=String(data.status||'Planned').slice(0,40), notes=String(data.notes||'').trim().slice(0,500), due=String(data.due_date||'');
  if(!['project','application','interview','resume'].includes(kind)||!title){res.status(400).json({error:'Choose a type and add a short title.'});return;}
  if(due && !/^\d{4}-\d{2}-\d{2}$/.test(due)){res.status(400).json({error:'Enter a valid due date.'});return;}
  const id=db.createStudentTrackerItem(student.id,{kind,title,status,due_date:due,notes}); res.status(201).json({id,items:db.listStudentTrackerItems(student.id)});
});
app.post('/api/listing-reports', rateLimit(10,60), (req:Request,res:Response) => {
  const kind=String(req.body?.kind||''), id=String(req.body?.id||'').slice(0,200), reason=String(req.body?.reason||'').slice(0,80), details=String(req.body?.details||'').trim().slice(0,500);
  if(!['event','opportunity','squad'].includes(kind)||!id||!reason){res.status(400).json({error:'Choose why this listing needs review.'});return;}
  const reportId=db.reportListing(kind,id,reason,details); res.status(201).json({success:true,report_id:reportId,message:'Thanks — the listing was sent for review.'});
});
app.get('/api/admin/listing-reports',requireAdmin,(req:Request,res:Response)=>{
 const status=String(req.query.status||'open');
 const rows=db.getDb().prepare('SELECT * FROM listing_reports WHERE status=? ORDER BY created_at ASC LIMIT 500').all(status) as any[];
 res.json({reports:rows});
});
app.patch('/api/admin/listing-reports/:reportId',requireAdmin,(req:Request,res:Response)=>{
 const status=String(req.body?.status||''),note=String(req.body?.reviewer_note||'').trim().slice(0,500);
 if(!['reviewed','actioned','dismissed'].includes(status)){res.status(400).json({error:'Status must be reviewed, actioned, or dismissed.'});return;}
 const result=db.getDb().prepare('UPDATE listing_reports SET status=?,reviewer_note=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?').run(status,note,String(req.params.reportId));
 if(!result.changes){res.status(404).json({error:'Report not found.'});return;}res.json({success:true,status});
});
app.get('/api/admin/student-safety-reports',requireAdmin,(req:Request,res:Response)=>{
 const status=String(req.query.status||'open');const rows=db.getDb().prepare('SELECT r.id,r.reporter_student_id,r.reported_student_id,r.squad_id,r.reason,r.details,r.status,r.created_at,s.display_name AS reported_name FROM student_safety_reports r LEFT JOIN students s ON s.id=r.reported_student_id WHERE r.status=? ORDER BY r.created_at ASC LIMIT 500').all(status) as any[];res.json({reports:rows});
});
app.patch('/api/admin/student-safety-reports/:reportId',requireAdmin,(req:Request,res:Response)=>{
 const status=String(req.body?.status||'');if(!['reviewed','actioned','dismissed'].includes(status)){res.status(400).json({error:'Status must be reviewed, actioned, or dismissed.'});return;}const result=db.getDb().prepare('UPDATE student_safety_reports SET status=? WHERE id=?').run(status,String(req.params.reportId));if(!result.changes){res.status(404).json({error:'Report not found.'});return;}res.json({success:true,status});
});
app.get('/api/admin/usage-summary',requireAdmin,(_req:Request,res:Response)=>{
 res.json({window_days:30,anonymous:true,summary:db.getAnonymousUsageSummary()});
});
app.post('/api/admin/listings/:kind/:id/verify',requireAdmin,(req:Request,res:Response)=>{
 const kind=String(req.params.kind),id=String(req.params.id),note=String(req.body?.verification_note||'').trim().slice(0,500),source=String(req.body?.verification_source_url||'').trim().slice(0,1000);
 const table=kind==='event'?'events':kind==='opportunity'?'opportunities':'';
 if(!table){res.status(400).json({error:'Only event and opportunity listings can be verified.'});return;}
 let sourceUrl:URL;try{sourceUrl=new URL(source);}catch{res.status(400).json({error:'Add the official employer or organizer listing URL used to verify this opportunity.'});return;}
 if(sourceUrl.protocol!=='https:'){res.status(400).json({error:'Verification sources must use HTTPS.'});return;}
 const result=db.getDb().prepare(`UPDATE ${table} SET last_verified_at=CURRENT_TIMESTAMP,verification_note=?,verification_source_url=? WHERE id=?`).run(note,sourceUrl.toString(),id);
 if(!result.changes){res.status(404).json({error:'Listing not found.'});return;}res.json({success:true,last_verified_at:new Date().toISOString(),verification_note:note,verification_source_url:sourceUrl.toString()});
});

// --- Events API ---
app.get('/api/events', (req: Request, res: Response) => {
  const events = db.getAllEvents();
  res.json({ events, count: events.length });
});

app.post('/api/events', rateLimit(10, 60), (req: Request, res: Response) => {
  const data = req.body;
  if (!data) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }

  const name = String(data.name || '').trim();
  const start = String(data.start || '').trim();
  const end = String(data.end || '').trim();
  const url = String(data.url || '').trim();

  if (!name || !start || !end) {
    res.status(400).json({ error: 'Name, start date, and end date are required' });
    return;
  }

  if (name.length > 200) {
    res.status(400).json({ error: 'Event name exceeds 200 characters limit' });
    return;
  }

  // Dates are sorted as text in SQLite, so they must be strict YYYY-MM-DD (what <input type="date"> sends)
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoDate.test(start) || !isoDate.test(end) || Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) {
    res.status(400).json({ error: 'Start and end dates must be valid dates in YYYY-MM-DD format' });
    return;
  }
  if (end < start) {
    res.status(400).json({ error: 'End date cannot be before start date' });
    return;
  }

  if (url && url !== '#') {
    if (!url.startsWith('https://') && !url.startsWith('http://')) {
      res.status(400).json({ error: 'Event URL must start with http:// or https://' });
      return;
    }
    if (url.length > 500) {
      res.status(400).json({ error: 'Event URL exceeds 500 characters limit' });
      return;
    }
  }

  const cleanedData = {
    name,
    organizer: String(data.organizer || 'Student Chapter').trim().slice(0, 200),
    mode: String(data.mode || 'Offline').trim().slice(0, 50),
    city: String(data.city || 'Pan-India').trim().slice(0, 100),
    start: start.slice(0, 20),
    end: end.slice(0, 20),
    tags: Array.isArray(data.tags)
      ? data.tags.map((t: any) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 8)
      : String(data.tags || 'Innovation').slice(0, 200),
    url: url || '#',
    note: String(data.note || 'Verified opportunity').trim().slice(0, 500)
  };

  const eventId = db.addEvent(cleanedData);
  res.status(201).json({
    success: true,
    id: eventId,
    message: 'Hackathon added successfully'
  });
});

// --- Squad Up API ---
app.get('/api/squads', (req: Request, res: Response) => {
  const roleFilter = req.query.role as string | undefined;
  const hackathonFilter = req.query.hackathon as string | undefined;
  const student=currentStudent(req);
  const squads = db.getAllSquads(roleFilter, hackathonFilter).filter(squad=>!student||!squad.owner_student_id||!db.isStudentBlockedBetween(student.id,squad.owner_student_id)).map(squad=>{const {owner_student_id,identity_visible,...publicSquad}=squad;const isMine=Boolean(student&&owner_student_id===student.id),showIdentity=isMine||identity_visible!==false;return {...publicSquad,leader_name:showIdentity?squad.leader_name:'Code Mirchi student',leader_college:showIdentity?squad.leader_college:'College hidden',leader_id:owner_student_id||null,is_mine:isMine,join_enabled:Boolean(owner_student_id)}});
  res.json({ squads, count: squads.length });
});

app.post('/api/squads', rateLimit(10, 60), (req: Request, res: Response) => {
  const student=currentStudent(req);
  if(!student){res.status(401).json({error:'Sign in to publish and manage your squad.'});return;}
  const data = req.body;
  if (!data) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }

  const projectTitle = String(data.project_title || '').trim();
  const hackathonName = String(data.hackathon_name || '').trim();
  const description = String(data.description || '').trim();

  if (!projectTitle || !hackathonName || !description) {
    res.status(400).json({
      error: 'Project title, hackathon name, and description are required'
    });
    return;
  }

  if (projectTitle.length > 200) {
    res.status(400).json({ error: 'Project title exceeds 200 characters limit' });
    return;
  }
  if (hackathonName.length > 200) {
    res.status(400).json({ error: 'Hackathon name exceeds 200 characters limit' });
    return;
  }
  if (description.length > 1500) {
    res.status(400).json({ error: 'Description exceeds 1500 characters limit' });
    return;
  }

  let rolesNeeded = data.roles_needed;
  if (Array.isArray(rolesNeeded)) {
    rolesNeeded = rolesNeeded.map((r: any) => String(r).trim().slice(0, 50)).filter(Boolean).slice(0, 8);
  } else if (typeof rolesNeeded === 'string' && rolesNeeded.trim()) {
    rolesNeeded = rolesNeeded.split(',').map((r: string) => r.trim().slice(0, 50)).filter(Boolean).slice(0, 8);
  } else {
    rolesNeeded = ['Full-Stack Dev'];
  }

  let techStack = data.tech_stack;
  if (Array.isArray(techStack)) {
    techStack = techStack.map((t: any) => String(t).trim().slice(0, 50)).filter(Boolean).slice(0, 8);
  } else if (typeof techStack === 'string' && techStack.trim()) {
    techStack = techStack.split(',').map((t: string) => t.trim().slice(0, 50)).filter(Boolean).slice(0, 8);
  } else {
    techStack = ['React', 'Python'];
  }

  let currentMembers = Number(data.current_members) || 1;
  let teamSize = Number(data.team_size) || 4;
  currentMembers = Math.max(1, Math.min(10, currentMembers));
  teamSize = Math.max(currentMembers, Math.min(10, teamSize));

  const cleanedData = {
    hackathon_id: String(data.hackathon_id || '').trim().slice(0, 100),
    hackathon_name: hackathonName,
    project_title: projectTitle,
    leader_name: student.display_name,
    leader_college: String(data.leader_college || 'Campus Developer').trim().slice(0, 150),
    roles_needed: rolesNeeded,
    current_members: currentMembers,
    team_size: teamSize,
    tech_stack: techStack,
    description,
    contact_type: 'Private join requests',
    contact_value: '',
    status: 'Open',
    owner_student_id: student.id
  };

  const squadId = db.addSquadPost(cleanedData);
  res.status(201).json({
    success: true,
    id: squadId,
    message: 'Squad pitch posted successfully'
  });
});

app.post('/api/squads/:squadId/toggle', rateLimit(30, 60), (req: Request, res: Response) => {
  const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to manage your squad.'});return;}
  const squadId = req.params.squadId;
  const newStatus = db.toggleSquadStatus(squadId,student.id);
  if (!newStatus) {
    res.status(404).json({ error: 'Squad post not found or you do not own it.' });
    return;
  }
  res.json({ id: squadId, status: newStatus });
});

app.get('/api/student/squad-requests',(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to view squad requests.'});return;}
 const requests=db.listStudentSquadRequests(student.id).filter(row=>!row.owner_student_id||!db.isStudentBlockedBetween(student.id,row.owner_student_id)).filter(row=>!row.owner_student_id||!db.isStudentBlockedBetween(student.id,row.student_id));
 res.json({requests:requests.map(row=>{const {owner_student_id,student_id,...safeRow}=row;const isIncoming=owner_student_id===student.id;return {...safeRow,other_student_id:isIncoming?student_id:owner_student_id,other_display_name:isIncoming?row.display_name:undefined,email:isIncoming&&row.status==='accepted'?row.email:undefined,is_incoming:isIncoming}})});
});
app.post('/api/squads/:squadId/join',rateLimit(20,60),(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Create a student account to request to join this team.'});return;}
 const settings=db.getStudentSettings(student.id);if(db.countStudentJoinRequestsToday(student.id)>=settings.daily_join_limit){res.status(429).json({error:`Your daily limit of ${settings.daily_join_limit} team requests has been reached. You can send more tomorrow.`});return;}
 const message=String(req.body?.message||'').trim().slice(0,500);
 const id=db.requestSquadJoin(String(req.params.squadId),student.id,message);
 if(!id){res.status(409).json({error:'This team is full, closed, or you already sent a request.'});return;}
 res.status(201).json({id,message:'Join request sent to the team lead.'});
});
app.post('/api/student/squad-requests/:requestId/:decision',rateLimit(30,60),(req:Request,res:Response)=>{
 const student=currentStudent(req);if(!student){res.status(401).json({error:'Sign in to manage requests.'});return;}
 const decision=String(req.params.decision);if(!['accepted','declined'].includes(decision)){res.status(400).json({error:'Choose accept or decline.'});return;}
 const result=db.decideSquadJoinRequest(String(req.params.requestId),student.id,decision as 'accepted'|'declined');
 if(!result){res.status(409).json({error:'Request is unavailable or the team has no open capacity.'});return;}
 res.json(result);
});

// --- Opportunities API ---
app.get('/api/opportunities', (req: Request, res: Response) => {
  const typeFilter = req.query.type as string | undefined;
  const batchFilter = req.query.batch as string | undefined;
  const categoryFilter = req.query.category as string | undefined;
  const searchQuery = req.query.q as string | undefined;
  const opps = db.getAllOpportunities(typeFilter, batchFilter, categoryFilter, searchQuery);
  res.json({ opportunities: opps, count: opps.length });
});

app.get('/api/opportunities/:oppId', (req: Request, res: Response) => {
  const opp = db.getOpportunityById(req.params.oppId);
  if (!opp) {
    res.status(404).json({ error: 'Opportunity not found' });
    return;
  }
  res.json(opp);
});

app.post('/api/opportunities', rateLimit(10, 60), (req: Request, res: Response) => {
  const data = req.body;
  if (!data) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }

  const company = String(data.company || '').trim();
  const roleTitle = String(data.role_title || data.title || '').trim();
  const applyUrl = String(data.apply_url || '').trim();
  const description = String(data.description || '').trim();

  if (!company || !roleTitle || !applyUrl) {
    res.status(400).json({ error: 'Company name, role title, and application URL are required' });
    return;
  }

  if (company.length > 100) {
    res.status(400).json({ error: 'Company name exceeds 100 characters' });
    return;
  }
  if (roleTitle.length > 200) {
    res.status(400).json({ error: 'Role title exceeds 200 characters' });
    return;
  }
  if (description.length > 2000) {
    res.status(400).json({ error: 'Description exceeds 2000 characters' });
    return;
  }

  if (!applyUrl.startsWith('http://') && !applyUrl.startsWith('https://')) {
    res.status(400).json({ error: 'Application URL must start with http:// or https://' });
    return;
  }

  let batches = data.eligible_batches || data.batches;
  if (Array.isArray(batches)) {
    batches = batches.map((b: any) => String(b).trim().slice(0, 30)).filter(Boolean).slice(0, 5);
  } else if (typeof batches === 'string' && batches.trim()) {
    batches = batches.split(',').map((b: string) => b.trim().slice(0, 30)).filter(Boolean).slice(0, 5);
  } else {
    batches = ['2026 Batch', '2027 Batch'];
  }

  let skills = data.skills;
  if (Array.isArray(skills)) {
    skills = skills.map((s: any) => String(s).trim().slice(0, 40)).filter(Boolean).slice(0, 8);
  } else if (typeof skills === 'string' && skills.trim()) {
    skills = skills.split(',').map((s: string) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 8);
  } else {
    skills = ['DSA', 'Problem Solving'];
  }

  const cleanedData = {
    company,
    role_title: roleTitle,
    opportunity_type: String(data.opportunity_type || data.type || 'Summer Internship').trim().slice(0, 50),
    eligible_batches: batches,
    role_category: String(data.role_category || data.category || 'Software Engineering').trim().slice(0, 50),
    location: String(data.location || 'Pan-India / Remote').trim().slice(0, 100),
    stipend_or_ctc: String(data.stipend_or_ctc || data.stipend || 'Competitive').trim().slice(0, 50),
    apply_url: applyUrl.slice(0, 500),
    deadline: String(data.deadline || 'Rolling Apply').trim().slice(0, 50),
    description,
    skills,
    selection_process: String(data.selection_process || data.rounds || 'Online Assessment + Technical Interviews').trim().slice(0, 500),
    status: 'Active',
    featured: 0
  };

  const oppId = db.addOpportunity(cleanedData);
  res.status(201).json({
    success: true,
    id: oppId,
    message: 'Opportunity posted successfully'
  });
});

app.get('/api/saved-opportunities', (req: Request, res: Response) => {
  const savedIds = db.getSavedOpportunities();
  res.json({ saved: savedIds, saved_ids: savedIds, count: savedIds.length });
});

app.post('/api/saved-opportunities/:oppId/toggle', rateLimit(60, 60), (req: Request, res: Response) => {
  const saved = db.toggleSavedOpportunity(req.params.oppId);
  if (saved === null) {
    res.status(404).json({ error: 'Opportunity not found' });
    return;
  }
  res.json({ opportunity_id: req.params.oppId, saved });
});

// --- Projects API ---
app.get('/api/projects', (req: Request, res: Response) => {
  const level = req.query.level as string | undefined;
  const domain = req.query.domain as string | undefined;
  const search = (req.query.search || req.query.q) as string | undefined;
  const projects = db.getAllProjects(level, domain, search);
  res.json({ projects, count: projects.length });
});

app.get('/api/projects/:projectId', (req: Request, res: Response) => {
  const proj = db.getProjectById(req.params.projectId);
  if (!proj) {
    res.status(404).json({ error: 'Project blueprint not found' });
    return;
  }
  res.json({ project: proj });
});

app.post('/api/projects', rateLimit(20, 60), (req: Request, res: Response) => {
  const data = req.body || {};
  const title = String(data.title || '').trim();
  const tagline = String(data.tagline || '').trim();
  const problem = String(data.problem_statement || '').trim();

  if (!title) {
    res.status(400).json({ error: 'Project title is required.' });
    return;
  }
  if (!problem && !tagline) {
    res.status(400).json({ error: 'Tagline or Problem Statement is required.' });
    return;
  }
  if (title.length > 200 || tagline.length > 300 || problem.length > 5000) {
    res.status(400).json({ error: 'Title (200), tagline (300) or problem statement (5000) is too long.' });
    return;
  }
  for (const field of ['github_starter_url', 'github_sample']) {
    const v = data[field];
    if (v !== undefined && v !== null && v !== '' && !/^https?:\/\//i.test(String(v).trim())) {
      res.status(400).json({ error: 'GitHub starter URL must start with http:// or https://' });
      return;
    }
  }

  const newId = db.addProject(data);
  const created = db.getProjectById(newId);
  res.status(201).json({
    success: true,
    id: newId,
    project: created,
    message: 'Architecture Blueprint published to Community Vault!'
  });
});

app.get('/api/saved-projects', (req: Request, res: Response) => {
  const savedIds = db.getSavedProjects();
  res.json({ saved: savedIds, saved_ids: savedIds, count: savedIds.length });
});

app.post('/api/saved-projects/:projectId/toggle', rateLimit(60, 60), (req: Request, res: Response) => {
  const saved = db.toggleSavedProject(req.params.projectId);
  if (saved === null) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  res.json({ project_id: req.params.projectId, saved });
});

// --- Bookmarks API ---
app.get('/api/saved-events', (req: Request, res: Response) => {
  const savedIds = db.getSavedEventIds();
  res.json({ saved: savedIds });
});

app.post('/api/saved-events/:eventId/toggle', rateLimit(60, 60), (req: Request, res: Response) => {
  const eventId = req.params.eventId;
  const saved = db.toggleSavedEvent(eventId);
  if (saved === null) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }
  res.json({
    event_id: eventId,
    saved,
    message: saved ? 'Event saved' : 'Event removed from saved'
  });
});

// --- Resources API ---
app.get('/api/resources', (req: Request, res: Response) => {
  const category = (req.query.category as string) || 'all';
  const resources = db.getAllResources(category);
  res.json({ resources });
});

app.post('/api/resources/:resourceId/like', rateLimit(30, 60), (req: Request, res: Response) => {
  const resourceId = parseInt(req.params.resourceId, 10);
  if (Number.isNaN(resourceId)) {
    res.status(400).json({ error: 'Invalid resource id' });
    return;
  }
  const newLikes = db.likeResource(resourceId);
  res.json({ id: resourceId, likes: newLikes });
});

// --- Degrees & Roadmaps API ---
app.get('/api/degrees', (req: Request, res: Response) => {
  const degrees = db.getDegrees();
  const prefs = db.getUserPreferences();
  const selectedDegree = prefs.selected_degree || 'btech_cse';
  res.json({ degrees, selected_degree: selectedDegree });
});

app.get('/api/roadmap', (req: Request, res: Response) => {
  const prefs = db.getUserPreferences();
  const defaultDegree = prefs.selected_degree || 'btech_cse';
  const degreeId = (req.query.degree as string) || defaultDegree;
  const semesterNum = req.query.semester as string | undefined;

  const data = db.getDegreeRoadmap(degreeId, semesterNum);
  res.json(data);
});

app.post('/api/roadmap/toggle', rateLimit(60, 60), (req: Request, res: Response) => {
  const data = req.body || {};
  const taskId = data.task_id;
  const degreeId = data.degree_id || 'btech_cse';
  const semesterNum = data.semester_number;

  if (!taskId) {
    res.status(400).json({ error: 'task_id is required' });
    return;
  }

  const completed = data.completed;
  const newStatus = db.toggleTask(taskId, completed);
  const roadmapData = db.getDegreeRoadmap(degreeId, semesterNum);

  res.json({
    task_id: taskId,
    completed: newStatus,
    roadmap: roadmapData
  });
});

// --- Preferences API ---
app.all('/api/preferences', (req: Request, res: Response) => {
  if (req.method === 'POST') {
    const data = req.body || {};
    // Only the keys the app actually uses; this endpoint is unauthenticated
    const ALLOWED_PREFS = new Set(['selected_degree', 'selected_semester']);
    for (const [k, v] of Object.entries(data)) {
      if (!ALLOWED_PREFS.has(k)) continue;
      db.setUserPreference(k, String(v).slice(0, 100));
    }
    res.json({ success: true, preferences: db.getUserPreferences() });
    return;
  }
  res.json(db.getUserPreferences());
});

// --- Global Stats API ---
app.get('/api/stats', (req: Request, res: Response) => {
  const degreeId = (req.query.degree as string) || 'btech_cse';
  const stats = db.getStats(degreeId);
  res.json(stats);
});

// --- Portfolio Samples & Builder API ---
app.get('/api/portfolio/sample', (req: Request, res: Response) => {
  const role = ((req.query.role as string) || 'fullstack').toLowerCase();
  const samples: Record<string, any> = {
    fullstack: {
      name: 'Arjun Mehta',
      role: 'Full-Stack & Distributed Systems Developer',
      tagline: 'Building high-throughput web architectures, real-time sync engines, and production APIs.',
      location: 'Bengaluru / Delhi NCR, India',
      available_for: 'Summer 2026 SDE Internship / 6-Month Co-op',
      github: 'https://github.com/arjunmehta-dev',
      linkedin: 'https://linkedin.com/in/arjunmehtadev',
      twitter: 'https://x.com/arjun_codes',
      email: 'arjun.mehta.codes@gmail.com',
      website: 'https://arjunmehta.dev',
      skills: {
        languages: ['TypeScript', 'Go (Golang)', 'Python', 'C++', 'SQL'],
        frameworks: ['React', 'Next.js', 'Node.js', 'FastAPI', 'TailwindCSS'],
        databases: ['PostgreSQL', 'Redis', 'MongoDB', 'ClickHouse'],
        devops: ['Docker', 'Kubernetes', 'AWS (S3/EC2)', 'Kafka', 'GitHub Actions', 'Prometheus']
      },
      projects: [
        {
          title: 'Distributed Rate Limiter & Reverse Proxy',
          description: 'High-throughput token-bucket & sliding-window edge proxy capable of throttling 100k+ req/sec with sub-millisecond atomic Lua operations in Redis.',
          stack: ['Go', 'Redis', 'Lua', 'Docker', 'Prometheus'],
          live_url: 'https://proxy.arjunmehta.dev',
          github_url: 'https://github.com/arjunmehta-dev/edge-rate-limiter',
          metric: 'Throttles 100k+ req/sec with p99 latency <1.4ms across 3 distributed nodes.'
        },
        {
          title: 'Real-Time Collaborative Canvas (CRDTs)',
          description: 'Multiplayer whiteboard supporting concurrent freehand drawing, sticky notes, and conflict-free real-time state synchronization using Yjs and WebSockets.',
          stack: ['TypeScript', 'React', 'Node.js', 'WebSockets', 'Yjs', 'Redis'],
          live_url: 'https://canvas.arjunmehta.dev',
          github_url: 'https://github.com/arjunmehta-dev/collab-canvas',
          metric: 'Maintains sub-50ms peer update propagation for 60+ simultaneous room participants.'
        },
        {
          title: 'UPI Microservices Payment Gateway Switch',
          description: 'Financial routing engine simulating high-availability UPI transactions with Saga distributed orchestrations, idempotency locks, and dead-letter queues.',
          stack: ['Java', 'Spring Boot', 'Kafka', 'PostgreSQL', 'Resilience4j'],
          live_url: 'https://pay.arjunmehta.dev',
          github_url: 'https://github.com/arjunmehta-dev/upi-switch',
          metric: 'Achieves zero double-debit anomalies across 50,000 simulated concurrent orders.'
        }
      ],
      education: {
        college: 'Delhi Technological University (DTU)',
        degree: 'B.Tech in Computer Science & Engineering',
        batch: '2022 - 2026',
        cgpa: '8.8 / 10.0',
        highlight: 'National Finalist, Smart India Hackathon 2024 • Top 1.5% in LeetCode (Knight, 1950+ Rating)'
      }
    },
    aiml: {
      name: 'Priya Sharma',
      role: 'AI/ML Systems & GenAI Research Engineer',
      tagline: 'Crafting cross-lingual RAG pipelines, fine-tuned transformer architectures, and low-latency inference endpoints.',
      location: 'Hyderabad / Pune, India',
      available_for: 'Summer 2027 AI Internship / Research Fellow',
      github: 'https://github.com/priyasharma-ai',
      linkedin: 'https://linkedin.com/in/priyasharma-ai',
      twitter: 'https://x.com/priya_ml',
      email: 'priya.sharma.ml@gmail.com',
      website: 'https://priyasharma.ai',
      skills: {
        languages: ['Python', 'C++', 'SQL', 'TypeScript'],
        frameworks: ['PyTorch', 'FastAPI', 'Hugging Face', 'LangChain', 'vLLM'],
        databases: ['pgvector', 'Qdrant', 'ChromaDB', 'PostgreSQL', 'Redis'],
        devops: ['Docker', 'Triton Server', 'MLflow', 'Weights & Biases', 'GCP Vertex AI']
      },
      projects: [
        {
          title: 'Multilingual Legal RAG Engine',
          description: 'Cross-lingual document question-answering system for Indian legal statutes & govt gazettes across Hindi, Tamil, Telugu, and English with verifiable citations.',
          stack: ['Python', 'FastAPI', 'pgvector', 'BGE-M3', 'Llama-3', 'Docker'],
          live_url: 'https://legal-rag.priyasharma.ai',
          github_url: 'https://github.com/priyasharma-ai/multilingual-rag',
          metric: 'Delivers 94.2% retrieval recall across 15,000 gazette pages with <850ms time-to-first-token.'
        },
        {
          title: 'Automated AST Code Vulnerability Auditor',
          description: 'Static analysis bot parsing syntax trees with Tree-sitter to detect OWASP security flaws, enriched with quantized local LLMs for suggested patches.',
          stack: ['Python', 'Tree-sitter', 'FastAPI', 'GitHub API', 'Ollama'],
          live_url: 'https://auditbot.priyasharma.ai',
          github_url: 'https://github.com/priyasharma-ai/ast-sec-bot',
          metric: 'Detected 32 zero-day regex injection risks in open-source collegiate repositories.'
        }
      ],
      education: {
        college: 'IIIT Hyderabad',
        degree: 'B.Tech in Artificial Intelligence & Machine Learning',
        batch: '2023 - 2027',
        cgpa: '9.1 / 10.0',
        highlight: 'Published undergraduate preprint on cross-lingual embedding quantization.'
      }
    }
  };
  res.json(samples[role] || samples.fullstack);
});

app.post('/api/portfolio/generate', rateLimit(30, 60), (req: Request, res: Response) => {
  const data = req.body || {};
  // Coerce everything: malformed input used to throw (500), and unchecked URLs went straight into markdown links
  const str = (v: any, max = 300): string => (v === undefined || v === null ? '' : String(v)).slice(0, max);
  const httpUrl = (v: any): string => {
    const s = str(v, 500).trim();
    return /^https?:\/\//i.test(s) ? s : '';
  };
  const name = str(data.name) || 'Your Name';
  const role = str(data.role) || 'Full-Stack Developer';
  const tagline = str(data.tagline, 500) || 'Building high-performance software and distributed systems.';
  const location = str(data.location) || 'India';
  const github = httpUrl(data.github) || 'https://github.com';
  const linkedin = httpUrl(data.linkedin) || 'https://linkedin.com';
  const twitter = httpUrl(data.twitter);
  const email = str(data.email, 200).replace(/[\s()<>\[\]]/g, '') || 'developer@example.com';

  const skills = data.skills && typeof data.skills === 'object' && !Array.isArray(data.skills) ? data.skills : {};
  const projects = Array.isArray(data.projects) ? data.projects.filter((p: any) => p && typeof p === 'object').slice(0, 20) : [];
  const education = data.education && typeof data.education === 'object' ? data.education : {};

  const mdLines: string[] = [];
  mdLines.push(`# Hi there, I'm ${name} 👋`);
  mdLines.push(`### ${role} • 📍 ${location}\n`);
  mdLines.push(`> ${tagline}\n`);

  mdLines.push('## 📬 Connect With Me');
  const socialBadges: string[] = [];
  if (github) socialBadges.push(`[![GitHub](https://img.shields.io/badge/GitHub-100000?style=for-the-badge&logo=github&logoColor=white)](${github})`);
  if (linkedin) socialBadges.push(`[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](${linkedin})`);
  if (twitter) socialBadges.push(`[![X](https://img.shields.io/badge/X-000000?style=for-the-badge&logo=x&logoColor=white)](${twitter})`);
  if (email) socialBadges.push(`[![Email](https://img.shields.io/badge/Email-D14836?style=for-the-badge&logo=gmail&logoColor=white)](mailto:${email})`);
  mdLines.push(socialBadges.join(' ') + '\n');

  mdLines.push('## 🛠️ Technical Skills');
  for (const [category, skillList] of Object.entries(skills)) {
    if (Array.isArray(skillList) && skillList.length > 0) {
      const formattedCat = category.charAt(0).toUpperCase() + category.slice(1);
      const skillsStr = skillList.map((s) => `\`${s}\``).join(' • ');
      mdLines.push(`- **${formattedCat}**: ${skillsStr}`);
    }
  }
  mdLines.push('');

  mdLines.push('## 🚀 Featured Engineering Projects');
  for (const p of projects) {
    const title = str(p.title) || 'Project';
    const desc = str(p.description, 1000);
    const stackStr = Array.isArray(p.stack) ? p.stack.map((s: any) => str(s, 40)).join(', ') : '';
    const metric = str(p.metric, 300);
    const liveUrl = httpUrl(p.live_url);
    const repoUrl = httpUrl(p.github_url);

    mdLines.push(`### ⚡ [${title}](${liveUrl || repoUrl || '#'})`);
    mdLines.push(desc);
    if (metric) mdLines.push(`- 📈 **Key Metric / Impact**: ${metric}`);
    if (stackStr) mdLines.push(`- 🧩 **Tech Stack**: \`${stackStr}\``);

    const links: string[] = [];
    if (liveUrl) links.push(`[🌐 Live Demo](${liveUrl})`);
    if (repoUrl) links.push(`[💻 GitHub Repository](${repoUrl})`);
    if (links.length > 0) mdLines.push(`- 🔗 ${links.join(' | ')}`);
    mdLines.push('');
  }

  if (education && Object.keys(education).length > 0) {
    mdLines.push('## 🎓 Education & Credentials');
    const col = education.college || '';
    const deg = education.degree || '';
    const batch = education.batch || '';
    const cgpa = education.cgpa || '';
    const hl = education.highlight || '';
    mdLines.push(`- **${deg}** — ${col} (${batch})`);
    if (cgpa) mdLines.push(`- **Academic Score**: ${cgpa}`);
    if (hl) mdLines.push(`- **Notable Recognition**: ${hl}`);
    mdLines.push('');
  }

  mdLines.push('---\n*Generated with [CODE MIRCHI](https://launchpadindia.dev) • Built for ambitious Indian engineering students.*');

  res.json({
    success: true,
    markdown: mdLines.join('\n')
  });
});

// --- Resume ATS Analyzer API ---
app.post('/api/resume/analyze', rateLimit(40, 60), (req: Request, res: Response) => {
  const data = req.body || {};
  const text = String(data.text || '').trim();

  if (!text) {
    res.status(400).json({ error: 'No resume text provided for analysis' });
    return;
  }

  const lowerText = text.toLowerCase();
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  // 1. Live URLs & Repos
  const hasGithub = /github\.com\/[a-zA-Z0-9_\-]+/.test(text);
  const hasLinkedin = /linkedin\.com\/in\/[a-zA-Z0-9_\-]+/.test(text);
  const liveDeployDomains = [
    'vercel.app', 'netlify.app', 'render.com', 'railway.app',
    'github.io', 'fly.dev', 'onrender.com', 'herokuapp.com', 'surge.sh', 'pages.dev'
  ];
  const foundLiveUrls = liveDeployDomains.filter((dom) => lowerText.includes(dom));
  const genericUrlMatches = text.match(/https?:\/\/[^\s<>"']+/g) || [];

  // 2. Action Verbs
  const strongVerbs = [
    'architected', 'engineered', 'designed', 'implemented', 'benchmarked',
    'containerized', 'reduced', 'accelerated', 'orchestrated', 'automated',
    'integrated', 'spearheaded', 'refactored', 'optimized', 'streamlined',
    'deployed', 'migrated', 'scaled', 'profiled', 'secured', 'constructed'
  ];
  const foundStrongVerbs = Array.from(new Set(strongVerbs.filter((v) => new RegExp(`\\b${v}\\b`).test(lowerText))));

  // Weak/Passive Verbs
  const weakVerbs = [
    'worked on', 'responsible for', 'helped in', 'assisted with',
    'learned', 'tried', 'participated in', 'involved in', 'handled basics', 'familiar with'
  ];
  const foundWeakVerbs = weakVerbs.filter((w) => lowerText.includes(w));

  // 3. Measurable Metrics (XYZ formula)
  const metricPatterns = [
    /\b\d+(?:\.\d+)?%/g,
    /\b\d+\+?\s?ms\b/g,
    /\b\d+k\+?\b/g,
    /\b\d+\s?(req\/s|rps|tps)\b/g,
    /\b(top\s\d+|rank\s\d+)\b/g,
    /\b\d+\+?\s?(users|teams|stars|forks|downloads)\b/g
  ];
  const foundMetrics: string[] = [];
  for (const pat of metricPatterns) {
    const matches = lowerText.match(pat);
    if (matches) foundMetrics.push(...matches);
  }

  // 4. Fresher Red Flags
  const redFlagTriggers: Record<string, RegExp[]> = {
    'High School Board / Roll No': [/\b(10th|12th|cbse|icse|matriculation|intermediate|ssc|hsc)\b/],
    'Declaration Clause': [/\bhereby declare\b/, /\btrue to the best of my knowledge\b/, /\bdeclaration\b/],
    'Personal Details Clutter': [/\bfather'?s? name\b/, /\bmarital status\b/, /\bdate of birth\b/, /\bd\.o\.b\b/, /\bpermanent address\b/],
    'Vague Hobbies': [/\bhobbies:? (listening to music|cricket|watching movies|reading books|travelling)\b/],
    'Skill Bars / Percentages': [/(proficiency:?\s?\d+%)/, /(rating:?\s?\d+\/10)/]
  };

  const foundRedFlags: string[] = [];
  for (const [label, patterns] of Object.entries(redFlagTriggers)) {
    for (const pat of patterns) {
      if (pat.test(lowerText)) {
        foundRedFlags.push(label);
        break;
      }
    }
  }

  // 5. ATS Section Headers
  const standardHeaders = ['education', 'experience', 'projects', 'skills', 'technical skills', 'achievements', 'certifications'];
  const foundHeaders = standardHeaders.filter((h) => lowerText.includes(h));

  // Score Calculation
  let scoreProof = 0;
  if (hasGithub) scoreProof += 10;
  if (hasLinkedin) scoreProof += 5;
  if (foundLiveUrls.length > 0 || genericUrlMatches.length >= 2) scoreProof += 10;
  scoreProof = Math.min(25, scoreProof);

  const scoreMetrics = Math.min(25, foundMetrics.length * 6 + (foundStrongVerbs.length >= 4 ? 5 : 0));
  let scoreVerbs = Math.min(25, foundStrongVerbs.length * 5 - foundWeakVerbs.length * 4);
  scoreVerbs = Math.max(0, scoreVerbs);

  let scoreStructure = 15;
  if (foundHeaders.length >= 3) scoreStructure += 10;
  if (foundRedFlags.length > 0) scoreStructure -= foundRedFlags.length * 5;
  scoreStructure = Math.max(0, Math.min(25, scoreStructure));

  let totalScore = scoreProof + scoreMetrics + scoreVerbs + scoreStructure;
  totalScore = Math.max(5, Math.min(100, totalScore));

  let grade = '';
  let badgeClass = '';
  let summary = '';

  if (totalScore >= 88) {
    grade = 'Strong resume signals 🔥';
    badgeClass = 'grade-elite';
    summary = 'Strong text signals across links, quantified impact, action language, and sections. Check every claim and tailor the resume to each role.';
  } else if (totalScore >= 72) {
    grade = 'Good resume foundation ↗';
    badgeClass = 'grade-competitive';
    summary = 'A solid base. Add specific outcomes, relevant links, and clear project details. This score is not an interview prediction.';
  } else if (totalScore >= 50) {
    grade = 'Add evidence ⚠️';
    badgeClass = 'grade-warning';
    summary = 'Add measurable results and links that support your project claims. Use only accurate metrics.';
  } else {
    grade = 'Needs revision 🛠️';
    badgeClass = 'grade-danger';
    summary = 'Review the flagged wording and make your education, skills, projects, and experience easy to scan. No score guarantees an interview.';
  }

  const bulletRewrites = [
    {
      weak: 'Worked on a food delivery app using React and Node.js.',
      strong: 'Architected a full-stack food delivery app with React and Node.js; cut checkout latency by 35% through Redis query caching.'
    },
    {
      weak: 'Responsible for machine learning model training and testing.',
      strong: 'Engineered a multilingual RAG pipeline using FastAPI and pgvector, achieving 94% retrieval accuracy across 5,000 documents.'
    },
    {
      weak: 'Made a chat application using socket programming.',
      strong: 'Implemented a real-time collaborative chat engine with WebSockets and Redis Pub/Sub, sustaining 1,500 concurrent connections at <45ms jitter.'
    }
  ];

  res.json({
    score: totalScore,
    grade,
    badge_class: badgeClass,
    summary,
    word_count: wordCount,
    breakdown: {
      proof_score: scoreProof,
      metrics_score: scoreMetrics,
      verbs_score: scoreVerbs,
      structure_score: scoreStructure
    },
    findings: {
      has_github: hasGithub,
      has_linkedin: hasLinkedin,
      live_urls_detected: foundLiveUrls.length > 0 || genericUrlMatches.length >= 2,
      strong_verbs_count: foundStrongVerbs.length,
      strong_verbs_list: foundStrongVerbs.slice(0, 6),
      weak_verbs_found: foundWeakVerbs,
      metrics_found_count: foundMetrics.length,
      red_flags: foundRedFlags
    },
    bullet_rewrites: bulletRewrites
  });
});

// --- Admin Database Backup Endpoints ---
app.post('/api/admin/backup', rateLimit(5, 60), requireAdmin, (req: Request, res: Response) => {
  const result = backup.createBackup();
  const statusCode = result.success ? 200 : 500;
  res.status(statusCode).json(result);
});

app.get('/api/admin/backups', rateLimit(30, 60), requireAdmin, (req: Request, res: Response) => {
  const backups = backup.listBackups();
  res.json({ backups, count: backups.length });
});

// --- Redirects ---
app.get(['/roadmap', '/roadmap.html', '/roadmaps'], (req: Request, res: Response) => {
  res.redirect(302, '/degree-roadmaps');
});

// --- Specific SEO files ---
app.get('/robots.txt', (req: Request, res: Response) => {
  const p = path.resolve(process.cwd(), 'robots.txt');
  if (fs.existsSync(p)) {
    res.type('text/plain').sendFile(p);
  } else {
    res.type('text/plain').send('User-agent: *\nAllow: /\n');
  }
});

app.get('/sitemap.xml', (req: Request, res: Response) => {
  const p = path.resolve(process.cwd(), 'sitemap.xml');
  if (fs.existsSync(p)) {
    res.type('application/xml').sendFile(p);
  } else {
    res.status(404).send('Not found');
  }
});

// --- Static assets ---
const ALLOWED_EXTENSIONS = new Set(['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.svg', '.webp', '.ico', '.json', '.xml', '.txt', '.woff', '.woff2']);
const DENIED_EXTENSIONS = new Set(['.db', '.py', '.sh', '.env', '.sqlite', '.sqlite3', '.bak', '.tar', '.gz', '.zip', '.md', '.log']);

app.get('/vendor/pdfjs/:asset', (req: Request, res: Response) => {
  const asset = String(req.params.asset);
  if (!['pdf.min.mjs', 'pdf.worker.min.mjs'].includes(asset)) {
    res.status(404).end();
    return;
  }
  res.sendFile(path.resolve(process.cwd(), 'node_modules/pdfjs-dist/build', asset));
});

app.get('*', (req: Request, res: Response) => {
  const reqPath = req.path.replace(/^\/+/, '');

  if (reqPath.startsWith('..') || reqPath.includes('backups') || reqPath.startsWith('.')) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const ext = path.extname(reqPath).toLowerCase();
  if (
    DENIED_EXTENSIONS.has(ext) ||
    ['workspace.test.ts', 'app.py', 'database.py', 'backup.py', 'run.sh', 'launchpad.db', 'package.json', 'package-lock.json', 'tsconfig.json', 'metadata.json'].includes(reqPath) ||
    reqPath.startsWith('node_modules') ||
    reqPath.startsWith('server/')
  ) {
    res.status(403).json({ error: 'Access to internal system files is forbidden' });
    return;
  }

  const localFilePath = path.resolve(process.cwd(), reqPath);

  if (ALLOWED_EXTENSIONS.has(ext) && fs.existsSync(localFilePath) && fs.statSync(localFilePath).isFile()) {
    res.sendFile(localFilePath);
    return;
  }

  // Fallback to index.html for SPA routing
  const indexPath = path.resolve(process.cwd(), 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).send('Not found');
  }
});

// --- Background Backup Worker (every 12 hours) ---
setInterval(() => {
  try {
    backup.createBackup();
  } catch (e) {
    console.error('Scheduled backup error:', e);
  }
}, 12 * 3600 * 1000);

// --- Error handler (JSON, no stack traces) ---
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Payload too large' });
    return;
  }
  console.error(`Unhandled error on ${req.method} ${req.path}:`, err);
  res.status(500).json({ error: 'Internal server error' });
});

// --- Server Startup ---
// The 12h timer restarts with every deploy/sleep, so also back up on boot if the newest backup is stale
try {
  const newest = backup.listBackups()[0];
  if (!newest || Date.now() - new Date(newest.modified.replace(' ', 'T') + 'Z').getTime() > 12 * 3600 * 1000) {
    backup.createBackup();
  }
} catch (e) {
  console.error('Startup backup error:', e);
}

app.listen(PORT, HOST, () => {
  console.log(`🌶️ CODE MIRCHI running on http://${HOST}:${PORT}`);
});
