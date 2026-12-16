import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

import {dataPath} from './config.js';
const DB_PATH = dataPath;

let dbInstance: DatabaseSync | null = null;

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      organizer TEXT NOT NULL,
      city TEXT NOT NULL,
      mode TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      tags TEXT NOT NULL,
      note TEXT,
      url TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      type TEXT NOT NULL,
      icon TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      url TEXT NOT NULL,
      likes INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS degrees (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      full_title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL,
      duration_years INTEGER DEFAULT 4,
      semesters_count INTEGER DEFAULT 8
    );
    CREATE TABLE IF NOT EXISTS roadmap_semesters (
      id TEXT PRIMARY KEY,
      degree_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      semester_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      focus_areas TEXT NOT NULL,
      academic_core TEXT NOT NULL,
      industry_prep TEXT NOT NULL,
      milestone TEXT NOT NULL,
      FOREIGN KEY (degree_id) REFERENCES degrees(id)
    );
    CREATE TABLE IF NOT EXISTS roadmap_tasks (
      id TEXT PRIMARY KEY,
      semester_id TEXT NOT NULL,
      task_order INTEGER NOT NULL,
      task_text TEXT NOT NULL,
      category TEXT NOT NULL,
      FOREIGN KEY (semester_id) REFERENCES roadmap_semesters(id)
    );
    CREATE TABLE IF NOT EXISTS user_progress (
      task_id TEXT PRIMARY KEY,
      completed BOOLEAN NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS saved_events (
      event_id TEXT PRIMARY KEY,
      saved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (event_id) REFERENCES events(id)
    );
    CREATE TABLE IF NOT EXISTS user_preferences (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS squad_posts (
      id TEXT PRIMARY KEY,
      hackathon_id TEXT,
      hackathon_name TEXT NOT NULL,
      project_title TEXT NOT NULL,
      leader_name TEXT NOT NULL,
      leader_college TEXT NOT NULL,
      roles_needed TEXT NOT NULL,
      current_members INTEGER DEFAULT 1,
      team_size INTEGER DEFAULT 4,
      tech_stack TEXT NOT NULL,
      description TEXT NOT NULL,
      contact_type TEXT NOT NULL,
      contact_value TEXT NOT NULL,
      status TEXT DEFAULT 'Open',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      owner_student_id TEXT REFERENCES students(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS opportunities (
      id TEXT PRIMARY KEY,
      company TEXT NOT NULL,
      role_title TEXT NOT NULL,
      opportunity_type TEXT NOT NULL,
      eligible_batches TEXT NOT NULL,
      role_category TEXT NOT NULL,
      location TEXT NOT NULL,
      stipend_or_ctc TEXT NOT NULL,
      apply_url TEXT NOT NULL,
      deadline TEXT,
      description TEXT NOT NULL,
      skills TEXT NOT NULL,
      selection_process TEXT,
      status TEXT DEFAULT 'Active',
      featured BOOLEAN DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS saved_opportunities (
      opportunity_id TEXT PRIMARY KEY,
      saved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (opportunity_id) REFERENCES opportunities(id)
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      tagline TEXT NOT NULL,
      level TEXT NOT NULL,
      domain TEXT NOT NULL,
      problem_statement TEXT NOT NULL,
      target_audience TEXT NOT NULL,
      tech_stack TEXT NOT NULL,
      architecture_diagram TEXT NOT NULL,
      components TEXT NOT NULL,
      data_flow TEXT NOT NULL,
      database_schema TEXT NOT NULL,
      interview_qa TEXT NOT NULL,
      milestones TEXT NOT NULL,
      github_starter_url TEXT,
      stars INTEGER DEFAULT 0,
      featured BOOLEAN DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS saved_projects (
      project_id TEXT PRIMARY KEY,
      saved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (project_id) REFERENCES projects(id)
    );
    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS student_sessions (
      token_hash TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS student_profiles (
      student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
      degree_id TEXT NOT NULL DEFAULT 'btech_cse',
      year INTEGER NOT NULL DEFAULT 1,
      semester INTEGER NOT NULL DEFAULT 1,
      interests TEXT NOT NULL DEFAULT '[]',
      goal TEXT NOT NULL DEFAULT 'exploring',
      weekly_minutes INTEGER NOT NULL DEFAULT 300,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS student_settings (
      student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
      show_public_profile INTEGER NOT NULL DEFAULT 1,
      daily_join_limit INTEGER NOT NULL DEFAULT 5 CHECK (daily_join_limit BETWEEN 1 AND 10),
      analytics_opt_in INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS student_blocks (
      blocker_student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      blocked_student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (blocker_student_id, blocked_student_id),
      CHECK (blocker_student_id <> blocked_student_id)
    );
    CREATE TABLE IF NOT EXISTS student_safety_reports (
      id TEXT PRIMARY KEY,
      reporter_student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      reported_student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
      squad_id TEXT REFERENCES squad_posts(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS anonymous_usage_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_name TEXT NOT NULL,
      area TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS student_saved_items (
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('event','opportunity','project')),
      item_id TEXT NOT NULL,
      saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (student_id, kind, item_id)
    );
    CREATE TABLE IF NOT EXISTS student_task_progress (
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      task_id TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (student_id, task_id)
    );
    CREATE TABLE IF NOT EXISTS student_roadmap_nodes (
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      roadmap_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('not_started','learning','completed','skipped')),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(student_id,roadmap_id,node_id)
    );
    CREATE TABLE IF NOT EXISTS student_roadmap_settings (
      student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
      active_roadmap TEXT NOT NULL,
      weekly_minutes INTEGER NOT NULL DEFAULT 300,
      focus_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS student_tracker_items (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('project','application','interview','resume')),
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Planned',
      due_date TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS listing_reports (
      id TEXT PRIMARY KEY,
      listing_kind TEXT NOT NULL,
      listing_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      status TEXT NOT NULL DEFAULT 'open',
      reviewed_at TEXT,
      reviewer_note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS squad_join_requests (
      id TEXT PRIMARY KEY,
      squad_id TEXT NOT NULL REFERENCES squad_posts(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(squad_id, student_id)
    );
  `);
  const ensureColumn=(table:string,column:string,definition:string)=>{
    const columns=db.prepare(`PRAGMA table_info(${table})`).all() as any[];
    if(!columns.some(row=>row.name===column))db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  db.exec(`CREATE TABLE IF NOT EXISTS request_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS request_limits_expiry ON request_limits(expires_at);
    CREATE TABLE IF NOT EXISTS admin_mfa_state (fingerprint TEXT PRIMARY KEY,last_step INTEGER NOT NULL);`);
  ensureColumn('students','email_verified_at','TEXT');
  ensureColumn('student_sessions','auth_provider',"TEXT NOT NULL DEFAULT 'legacy'");
  ensureColumn('squad_posts','owner_student_id','TEXT REFERENCES students(id) ON DELETE SET NULL');
  ensureColumn('events','last_verified_at','TEXT');
  ensureColumn('events','verification_note',"TEXT NOT NULL DEFAULT ''");
  ensureColumn('events','verification_source_url','TEXT');
  ensureColumn('opportunities','last_verified_at','TEXT');
  ensureColumn('opportunities','verification_note',"TEXT NOT NULL DEFAULT ''");
  ensureColumn('opportunities','verification_source_url','TEXT');
  ensureColumn('listing_reports','status',"TEXT NOT NULL DEFAULT 'open'");
  ensureColumn('listing_reports','reviewed_at','TEXT');
  ensureColumn('listing_reports','reviewer_note',"TEXT NOT NULL DEFAULT ''");
}

// Consistent point-in-time copy of the live database. Copying the .db file while the server is
// writing can produce a torn/corrupt backup; VACUUM INTO is the safe way to snapshot SQLite.
export function snapshotTo(destPath: string): void {
  getDb().exec(`VACUUM INTO '${destPath.replace(/'/g, "''")}'`);
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    fs.mkdirSync(path.dirname(DB_PATH),{recursive:true,mode:0o700});
    dbInstance = new DatabaseSync(DB_PATH);
    fs.chmodSync(DB_PATH,0o600);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    initSchema(dbInstance);
  }
  return dbInstance;
}

// --- Events Operations ---

export interface EventItem {
  id: string;
  name: string;
  organizer: string;
  city: string;
  mode: string;
  start: string;
  end: string;
  tags: string[];
  note: string;
  url: string;
  last_verified_at?: string | null;
  verification_note?: string;
  verification_source_url?: string | null;
}

export function getAllEvents(): EventItem[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM events ORDER BY start_date ASC').all() as any[];
  return rows.map((r) => {
    let tags: string[] = [];
    try {
      tags = JSON.parse(r.tags || '[]');
    } catch {
      tags = [r.tags || 'Hackathon'];
    }
    return {
      id: r.id,
      name: r.name,
      organizer: r.organizer,
      city: r.city,
      mode: r.mode,
      start: r.start_date,
      end: r.end_date,
      tags,
      note: r.note || '',
      url: r.url || '#',
      last_verified_at: r.last_verified_at || null,
      verification_note: r.verification_note || '',
      verification_source_url: r.verification_source_url || null
    };
  });
}

export function addEvent(data: Partial<EventItem>): string {
  const db = getDb();
  let eventId = data.id;
  if (!eventId) {
    const raw = (data.name || 'event').replace(/[^a-zA-Z0-9]/g, '-').toLowerCase().replace(/^-+|-+$/g, '');
    eventId = raw;
    const existing = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
    if (existing) {
      eventId = `${eventId}-${Date.now()}`;
    }
  }

  let tagsArr = data.tags || [];
  if (typeof tagsArr === 'string') {
    tagsArr = (tagsArr as string).split(',').map((s) => s.trim()).filter(Boolean);
  }

  db.prepare(`
    INSERT INTO events (id, name, organizer, city, mode, start_date, end_date, tags, note, url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    eventId,
    data.name || 'Untitled Event',
    data.organizer || 'Independent',
    data.city || 'Online',
    data.mode || 'Online',
    data.start || '',
    data.end || '',
    JSON.stringify(tagsArr),
    data.note || '',
    data.url || '#'
  );

  return eventId;
}

export function getSavedEventIds(): string[] {
  const db = getDb();
  const rows = db.prepare('SELECT event_id FROM saved_events').all() as any[];
  return rows.map((r) => r.event_id);
}

// Returns null when the event does not exist (saving would violate the foreign key and crash with a 500)
export function toggleSavedEvent(eventId: string): boolean | null {
  const db = getDb();
  const existing = db.prepare('SELECT event_id FROM saved_events WHERE event_id = ?').get(eventId);
  if (existing) {
    db.prepare('DELETE FROM saved_events WHERE event_id = ?').run(eventId);
    return false;
  } else {
    if (!db.prepare('SELECT 1 FROM events WHERE id = ?').get(eventId)) return null;
    db.prepare('INSERT INTO saved_events (event_id) VALUES (?)').run(eventId);
    return true;
  }
}

// --- Squad Posts Operations ---

export interface SquadPost {
  id: string;
  hackathon_id: string;
  hackathon_name: string;
  project_title: string;
  leader_name: string;
  leader_college: string;
  roles_needed: string[];
  current_members: number;
  team_size: number;
  tech_stack: string[];
  description: string;
  contact_type: string;
  contact_value: string;
  status: string;
  created_at: string;
  is_mine?: boolean;
  owner_student_id?: string | null;
  identity_visible?: boolean;
}

export function getAllSquads(roleFilter?: string | null, hackathonFilter?: string | null): SquadPost[] {
  const db = getDb();
  let query = 'SELECT * FROM squad_posts WHERE 1=1';
  const params: string[] = [];

  if (hackathonFilter && hackathonFilter.toLowerCase() !== 'all') {
    query += ' AND (LOWER(hackathon_id) LIKE ? OR LOWER(hackathon_name) LIKE ?)';
    const pat = `%${hackathonFilter.toLowerCase()}%`;
    params.push(pat, pat);
  }

  query += ' ORDER BY created_at DESC';
  const rows = (db.prepare(query).all(...params) as any[]);

  const results: SquadPost[] = [];
  for (const r of rows) {
    let rolesNeeded: string[] = [];
    let techStack: string[] = [];
    try {
      rolesNeeded = JSON.parse(r.roles_needed || '[]');
    } catch {
      rolesNeeded = [];
    }
    try {
      techStack = JSON.parse(r.tech_stack || '[]');
    } catch {
      techStack = [];
    }

    if (roleFilter && roleFilter.toLowerCase() !== 'all') {
      const rf = roleFilter.toLowerCase();
      const matches = rolesNeeded.some((role) => role.toLowerCase().includes(rf));
      if (!matches) continue;
    }

    results.push({
      id: r.id,
      hackathon_id: r.hackathon_id,
      hackathon_name: r.hackathon_name,
      project_title: r.project_title,
      leader_name: r.leader_name,
      leader_college: r.leader_college,
      roles_needed: rolesNeeded,
      current_members: r.current_members,
      team_size: r.team_size,
      tech_stack: techStack,
      description: r.description,
      contact_type: '',
      contact_value: '',
      owner_student_id: r.owner_student_id || null,
      identity_visible: r.owner_student_id ? getStudentSettings(r.owner_student_id).show_public_profile : true,
      status: r.status,
      created_at: r.created_at
    });
  }

  return results;
}

export function addSquadPost(data: any): string {
  const db = getDb();
  const postId = `squad-${Date.now()}`;
  const rolesJson = JSON.stringify(data.roles_needed || []);
  const techJson = JSON.stringify(data.tech_stack || []);

  db.prepare(`
    INSERT INTO squad_posts (
      id, hackathon_id, hackathon_name, project_title, leader_name,
      leader_college, roles_needed, current_members, team_size,
      tech_stack, description, contact_type, contact_value, status, owner_student_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    postId,
    data.hackathon_id || '',
    data.hackathon_name || 'Open Hackathon',
    data.project_title || 'Untitled Project',
    data.leader_name || 'Student Leader',
    data.leader_college || 'Campus Developer',
    rolesJson,
    Number(data.current_members) || 1,
    Number(data.team_size) || 4,
    techJson,
    data.description || '',
    data.contact_type || 'Discord',
    data.contact_value || '',
    data.status || 'Open',
    data.owner_student_id || null
  );

  return postId;
}

export function toggleSquadStatus(squadId: string, ownerStudentId: string): string | null {
  const db = getDb();
  const row = db.prepare('SELECT status,current_members,team_size FROM squad_posts WHERE id = ? AND owner_student_id = ?').get(squadId,ownerStudentId) as any;
  if (!row) return null;

  if(row.status!=='Open'&&row.current_members>=row.team_size)return null;
  const newStatus = row.status === 'Open' ? 'Filled' : 'Open';
  db.prepare('UPDATE squad_posts SET status = ? WHERE id = ?').run(newStatus, squadId);
  return newStatus;
}

export function requestSquadJoin(squadId:string,studentId:string,message:string):string|null {
 const db=getDb();
 const squad=db.prepare("SELECT status,current_members,team_size,owner_student_id FROM squad_posts WHERE id=?").get(squadId) as any;
 if(!squad||squad.status!=='Open'||squad.current_members>=squad.team_size||squad.owner_student_id===studentId)return null;
 if(squad.owner_student_id&&isStudentBlockedBetween(studentId,squad.owner_student_id))return null;
 const id=`join-${crypto.randomUUID()}`;
 try{db.prepare("INSERT INTO squad_join_requests(id,squad_id,student_id,message) VALUES(?,?,?,?)").run(id,squadId,studentId,message);return id;}catch{return null;}
}
export function listStudentSquadRequests(studentId:string):any[] {
 return getDb().prepare(`SELECT jr.id,jr.squad_id,jr.student_id,jr.message,jr.status,jr.created_at,
  sp.project_title,sp.hackathon_name,sp.owner_student_id,sp.status AS squad_status,s.display_name,s.email
  FROM squad_join_requests jr JOIN squad_posts sp ON sp.id=jr.squad_id JOIN students s ON s.id=jr.student_id
  WHERE jr.student_id=? OR sp.owner_student_id=? ORDER BY jr.created_at DESC`).all(studentId,studentId) as any[];
}
export function decideSquadJoinRequest(requestId:string,ownerId:string,decision:'accepted'|'declined'):any|null {
 const db=getDb();
 const row=db.prepare(`SELECT jr.id,jr.squad_id,jr.status,sp.current_members,sp.team_size,sp.status AS squad_status
  FROM squad_join_requests jr JOIN squad_posts sp ON sp.id=jr.squad_id WHERE jr.id=? AND sp.owner_student_id=?`).get(requestId,ownerId) as any;
 if(!row||row.status!=='pending')return null;
 if(decision==='accepted'&&(row.squad_status!=='Open'||row.current_members>=row.team_size))return null;
 db.prepare("UPDATE squad_join_requests SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(decision,requestId);
 if(decision==='accepted'){
  const count=row.current_members+1;
  db.prepare("UPDATE squad_posts SET current_members=?,status=? WHERE id=?").run(count,count>=row.team_size?'Filled':'Open',row.squad_id);
 }
 return {id:requestId,status:decision};
}

// --- Opportunities Operations ---

export interface OpportunityItem {
  id: string;
  company: string;
  role_title: string;
  opportunity_type: string;
  eligible_batches: string[];
  role_category: string;
  location: string;
  stipend_or_ctc: string;
  apply_url: string;
  deadline: string;
  description: string;
  skills: string[];
  selection_process: string;
  status: string;
  featured: number;
  created_at: string;
  last_verified_at?: string | null;
  verification_note?: string;
  verification_source_url?: string | null;
  title?: string;
  type?: string;
  category?: string;
  stipend?: string;
  rounds?: string;
}

function formatOpportunityRow(r: any): OpportunityItem {
  let eligibleBatches: string[] = [];
  let skills: string[] = [];
  try {
    eligibleBatches = JSON.parse(r.eligible_batches || '[]');
  } catch {
    eligibleBatches = [r.eligible_batches || '2026'];
  }
  try {
    skills = JSON.parse(r.skills || '[]');
  } catch {
    skills = [r.skills || 'DSA'];
  }

  return {
    ...r,
    eligible_batches: eligibleBatches,
    skills,
    title: r.role_title,
    type: r.opportunity_type,
    category: r.role_category,
    stipend: r.stipend_or_ctc,
    rounds: r.selection_process
  };
}

export function getAllOpportunities(
  typeFilter?: string | null,
  batchFilter?: string | null,
  categoryFilter?: string | null,
  searchQuery?: string | null
): OpportunityItem[] {
  const db = getDb();
  // The public board only shows active opportunities with a recent verification.
  // User submitted cards remain private to admins until an official source is checked.
  let query = "SELECT * FROM opportunities WHERE status='Active' AND last_verified_at IS NOT NULL AND last_verified_at >= datetime('now','-30 days')";
  const params: string[] = [];

  if (typeFilter && typeFilter !== 'all') {
    query += ' AND LOWER(opportunity_type) LIKE LOWER(?)';
    params.push(`%${typeFilter}%`);
  }

  if (batchFilter && batchFilter !== 'all') {
    query += ' AND eligible_batches LIKE ?';
    params.push(`%${batchFilter}%`);
  }

  if (categoryFilter && categoryFilter !== 'all') {
    query += ' AND LOWER(role_category) LIKE LOWER(?)';
    params.push(`%${categoryFilter}%`);
  }

  if (searchQuery && searchQuery.trim()) {
    const term = `%${searchQuery.trim()}%`;
    query += ' AND (company LIKE ? OR role_title LIKE ? OR skills LIKE ? OR location LIKE ?)';
    params.push(term, term, term, term);
  }

  query += ' ORDER BY featured DESC, created_at DESC';
  const rows = db.prepare(query).all(...params) as any[];
  return rows.map(formatOpportunityRow);
}

export function getOpportunityById(oppId: string): OpportunityItem | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM opportunities WHERE id = ?').get(oppId) as any;
  if (!row) return null;
  return formatOpportunityRow(row);
}

export function addOpportunity(data: any): string {
  const db = getDb();
  const oppId = `opp-${Date.now()}`;
  let batches = data.eligible_batches || data.batches || ['2026'];
  if (typeof batches === 'string') {
    batches = batches.split(',').map((s: string) => s.trim()).filter(Boolean);
  }

  let skills = data.skills || ['DSA', 'Problem Solving'];
  if (typeof skills === 'string') {
    skills = skills.split(',').map((s: string) => s.trim()).filter(Boolean);
  }

  db.prepare(`
    INSERT INTO opportunities (
      id, company, role_title, opportunity_type, eligible_batches,
      role_category, location, stipend_or_ctc, apply_url, deadline,
      description, skills, selection_process, status, featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    oppId,
    data.company || 'Tech Company',
    data.role_title || data.title || 'Software Engineering Intern',
    data.opportunity_type || data.type || 'Summer Internship',
    JSON.stringify(batches),
    data.role_category || data.category || 'Software Engineering',
    data.location || 'Pan-India / Remote',
    data.stipend_or_ctc || data.stipend || 'Competitive',
    data.apply_url || '#',
    data.deadline || 'Rolling Apply',
    data.description || '',
    JSON.stringify(skills),
    data.selection_process || data.rounds || 'Online Assessment + Technical Interview',
    data.status || 'Active',
    data.featured ? 1 : 0
  );

  return oppId;
}

export function getSavedOpportunities(): string[] {
  const db = getDb();
  const rows = db.prepare('SELECT opportunity_id FROM saved_opportunities ORDER BY saved_at DESC').all() as any[];
  return rows.map((r) => r.opportunity_id);
}

export function toggleSavedOpportunity(oppId: string): boolean | null {
  const db = getDb();
  const existing = db.prepare('SELECT opportunity_id FROM saved_opportunities WHERE opportunity_id = ?').get(oppId);
  if (existing) {
    db.prepare('DELETE FROM saved_opportunities WHERE opportunity_id = ?').run(oppId);
    return false;
  } else {
    if (!db.prepare('SELECT 1 FROM opportunities WHERE id = ?').get(oppId)) return null;
    db.prepare('INSERT INTO saved_opportunities (opportunity_id) VALUES (?)').run(oppId);
    return true;
  }
}

// --- Projects Operations ---

export interface ProjectItem {
  id: string;
  title: string;
  tagline: string;
  level: string;
  domain: string;
  problem_statement: string;
  target_audience: string;
  tech_stack: string[];
  architecture_diagram: string;
  components: any[];
  data_flow: string[];
  database_schema: string;
  interview_qa: any[];
  milestones: any[];
  github_starter_url: string;
  stars: number;
  featured: number;
  created_at: string;
  stack?: string[];
  diagram?: string;
  schema?: string;
  qa?: any[];
}

function formatProjectRow(r: any): ProjectItem {
  const parseJsonField = (val: any) => {
    if (typeof val === 'string') {
      try {
        return JSON.parse(val);
      } catch {
        return [];
      }
    }
    return val || [];
  };

  const techStack = parseJsonField(r.tech_stack);
  const components = parseJsonField(r.components);
  const dataFlow = parseJsonField(r.data_flow);
  const interviewQa = parseJsonField(r.interview_qa);
  const milestones = parseJsonField(r.milestones);

  return {
    ...r,
    tech_stack: techStack,
    components,
    data_flow: dataFlow,
    interview_qa: interviewQa,
    milestones,
    stack: techStack,
    diagram: r.architecture_diagram || '',
    schema: r.database_schema || '',
    qa: interviewQa
  };
}

export function getAllProjects(level?: string | null, domain?: string | null, search?: string | null): ProjectItem[] {
  const db = getDb();
  let query = 'SELECT * FROM projects WHERE 1=1';
  const params: string[] = [];

  if (level && !['all', 'all levels'].includes(level.toLowerCase())) {
    query += ' AND LOWER(level) = LOWER(?)';
    params.push(level);
  }

  if (domain && !['all', 'all domains'].includes(domain.toLowerCase())) {
    query += ' AND LOWER(domain) LIKE ?';
    params.push(`%${domain.toLowerCase()}%`);
  }

  if (search && search.trim()) {
    const pat = `%${search.toLowerCase().trim()}%`;
    query += ` AND (
      LOWER(title) LIKE ? OR
      LOWER(tagline) LIKE ? OR
      LOWER(problem_statement) LIKE ? OR
      LOWER(tech_stack) LIKE ? OR
      LOWER(domain) LIKE ?
    )`;
    params.push(pat, pat, pat, pat, pat);
  }

  query += ' ORDER BY featured DESC, stars DESC, created_at DESC';
  const rows = db.prepare(query).all(...params) as any[];
  return rows.map(formatProjectRow);
}

export function getProjectById(projectId: string): ProjectItem | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as any;
  if (!row) return null;
  return formatProjectRow(row);
}

export function addProject(data: any): string {
  const db = getDb();
  const projId = `proj-${Date.now()}`;

  let techStack = data.tech_stack || data.stack || ['React', 'Node.js'];
  if (typeof techStack === 'string') {
    techStack = techStack.split(',').map((s: string) => s.trim()).filter(Boolean);
  }

  let components = data.components || [];
  if (typeof components === 'string') {
    try {
      components = JSON.parse(components);
    } catch {
      components = [{ name: 'Core Service', role: components, tech: 'Standard' }];
    }
  }

  let dataFlow = data.data_flow || [];
  if (typeof dataFlow === 'string') {
    try {
      dataFlow = JSON.parse(dataFlow);
    } catch {
      dataFlow = dataFlow.split('\n').map((s: string) => s.trim()).filter(Boolean);
    }
  }

  let interviewQa = data.interview_qa || data.qa || [];
  if (typeof interviewQa === 'string') {
    try {
      interviewQa = JSON.parse(interviewQa);
    } catch {
      interviewQa = [];
    }
  }

  let milestones = data.milestones || [];
  if (typeof milestones === 'string') {
    try {
      milestones = JSON.parse(milestones);
    } catch {
      milestones = [{ phase: 'Phase 1', desc: milestones }];
    }
  }

  const tagline = data.tagline || data.summary || 'Production-grade distributed system blueprint';
  const archDiagram = data.architecture_diagram || data.diagram || data.system_diagram || '[Client] ---> [API Gateway] ---> [Microservice] ---> [Database]';
  const dbSchema = data.database_schema || data.schema || data.db_schema || '-- Primary schema\nCREATE TABLE records (id TEXT PRIMARY KEY);';
  const githubStarter = data.github_starter_url || data.github_sample || 'https://github.com';

  if (!components || components.length === 0) {
    components = [
      { name: 'Client Interface', role: 'Interactive user dashboard', tech: techStack[0] || 'React' },
      { name: 'Backend Service', role: 'Business logic execution and APIs', tech: techStack[1] || 'Node.js' },
      { name: 'Data Storage', role: 'Persistent storage and indexing', tech: techStack[2] || 'PostgreSQL' }
    ];
  }

  if (!dataFlow || dataFlow.length === 0) {
    dataFlow = [
      'Client issues authenticated request over HTTPS / WebSocket.',
      'API Gateway validates request, verifies rate limits, and routes to backend.',
      'Backend executes business logic and updates persistent storage.'
    ];
  }

  if (!milestones || milestones.length === 0) {
    milestones = [
      { phase: 'Phase 1', desc: 'Architecture design, schema definition, and container environment.' },
      { phase: 'Phase 2', desc: 'Core logic implementation and integration test suite.' },
      { phase: 'Phase 3', desc: 'Caching, worker queues, and performance benchmarking.' },
      { phase: 'Phase 4', desc: 'CI/CD pipeline and documentation deployment.' }
    ];
  }

  db.prepare(`
    INSERT INTO projects (
      id, title, tagline, level, domain, problem_statement,
      target_audience, tech_stack, architecture_diagram, components,
      data_flow, database_schema, interview_qa, milestones,
      github_starter_url, stars, featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    projId,
    data.title || 'Untitled Architecture Blueprint',
    tagline,
    data.level || 'Intermediate',
    data.domain || 'Full-Stack',
    data.problem_statement || '',
    data.target_audience || 'Engineering Students & Freshers',
    JSON.stringify(techStack),
    archDiagram,
    JSON.stringify(components),
    JSON.stringify(dataFlow),
    dbSchema,
    JSON.stringify(interviewQa),
    JSON.stringify(milestones),
    githubStarter,
    0,
    data.featured ? 1 : 0
  );

  return projId;
}

export function getSavedProjects(): string[] {
  const db = getDb();
  const rows = db.prepare('SELECT project_id FROM saved_projects ORDER BY saved_at DESC').all() as any[];
  return rows.map((r) => r.project_id);
}

export function toggleSavedProject(projectId: string): boolean | null {
  const db = getDb();
  const existing = db.prepare('SELECT project_id FROM saved_projects WHERE project_id = ?').get(projectId);
  if (existing) {
    db.prepare('DELETE FROM saved_projects WHERE project_id = ?').run(projectId);
    return false;
  } else {
    if (!db.prepare('SELECT 1 FROM projects WHERE id = ?').get(projectId)) return null;
    db.prepare('INSERT INTO saved_projects (project_id) VALUES (?)').run(projectId);
    return true;
  }
}

// --- Resources Operations ---

export function getAllResources(category?: string | null): any[] {
  const db = getDb();
  if (category && category !== 'all') {
    return db.prepare('SELECT * FROM resources WHERE category = ? ORDER BY id ASC').all(category) as any[];
  }
  return db.prepare('SELECT * FROM resources ORDER BY id ASC').all() as any[];
}

export function likeResource(resourceId: number): number {
  const db = getDb();
  db.prepare('UPDATE resources SET likes = likes + 1 WHERE id = ?').run(resourceId);
  const row = db.prepare('SELECT likes FROM resources WHERE id = ?').get(resourceId) as any;
  return row ? row.likes : 0;
}

// --- Degree & Semester Roadmap Operations ---

export function getDegrees(): any[] {
  const db = getDb();
  return db.prepare('SELECT * FROM degrees').all() as any[];
}

export function getDegreeRoadmap(degreeId = 'btech_cse', semesterNum?: string | number | null): any {
  const db = getDb();

  let degreeRow = db.prepare('SELECT * FROM degrees WHERE id = ?').get(degreeId) as any;
  if (!degreeRow) {
    degreeId = 'btech_cse';
    degreeRow = db.prepare('SELECT * FROM degrees WHERE id = ?').get(degreeId) as any;
  }

  const semesterRows = db.prepare(`
    SELECT * FROM roadmap_semesters
    WHERE degree_id = ?
    ORDER BY semester_number ASC
  `).all(degreeId) as any[];

  const allTasks = db.prepare(`
    SELECT t.*, rs.degree_id, rs.semester_number
    FROM roadmap_tasks t
    JOIN roadmap_semesters rs ON t.semester_id = rs.id
    WHERE rs.degree_id = ?
    ORDER BY t.task_order ASC
  `).all(degreeId) as any[];

  const progressRows = db.prepare('SELECT task_id, completed FROM user_progress').all() as any[];
  const progressMap: Record<string, boolean> = {};
  for (const r of progressRows) {
    progressMap[r.task_id] = Boolean(r.completed);
  }

  const totalDegreeTasks = allTasks.length;
  const completedDegreeTasks = allTasks.filter((t) => progressMap[t.id]).length;

  const semesters: any[] = [];
  for (const sRow of semesterRows) {
    const semTasks: any[] = [];
    for (const t of allTasks) {
      if (t.semester_id === sRow.id) {
        semTasks.push({
          id: t.id,
          order: t.task_order,
          text: t.task_text,
          category: t.category,
          completed: Boolean(progressMap[t.id])
        });
      }
    }

    const semCompleted = semTasks.filter((st) => st.completed).length;
    const semTotal = semTasks.length;
    const semPercent = semTotal > 0 ? Math.round((semCompleted / semTotal) * 100) : 0;

    let focusAreas: string[] = [];
    try {
      focusAreas = JSON.parse(sRow.focus_areas || '[]');
    } catch {
      focusAreas = [];
    }

    semesters.push({
      id: sRow.id,
      year: sRow.year,
      semester_number: sRow.semester_number,
      title: sRow.title,
      focus_areas: focusAreas,
      academic_core: sRow.academic_core,
      industry_prep: sRow.industry_prep,
      milestone: sRow.milestone,
      tasks: semTasks,
      tasks_count: semTotal,
      completed_count: semCompleted,
      progress_percent: semPercent
    });
  }

  const overallProgress = totalDegreeTasks > 0 ? Math.round((completedDegreeTasks / totalDegreeTasks) * 100) : 0;

  let activeSemester: any = null;
  if (semesterNum) {
    const sNum = Number(semesterNum);
    if (!isNaN(sNum)) {
      activeSemester = semesters.find((s) => s.semester_number === sNum);
    }
  }

  if (!activeSemester && semesters.length > 0) {
    activeSemester = semesters[0];
  }

  return {
    degree: degreeRow,
    semesters,
    active_semester: activeSemester,
    overall_stats: {
      total_tasks: totalDegreeTasks,
      completed_tasks: completedDegreeTasks,
      progress_percent: overallProgress
    }
  };
}

export function toggleTask(taskId: string, completed?: boolean | null): boolean {
  const db = getDb();
  const row = db.prepare('SELECT completed FROM user_progress WHERE task_id = ?').get(taskId) as any;

  let newVal: boolean;
  if (!row) {
    newVal = completed === undefined || completed === null ? true : Boolean(completed);
    db.prepare('INSERT INTO user_progress (task_id, completed) VALUES (?, ?)').run(taskId, newVal ? 1 : 0);
  } else {
    newVal = completed === undefined || completed === null ? !row.completed : Boolean(completed);
    db.prepare('UPDATE user_progress SET completed = ?, updated_at = CURRENT_TIMESTAMP WHERE task_id = ?').run(
      newVal ? 1 : 0,
      taskId
    );
  }

  return newVal;
}

// --- Preferences Operations ---

export function setUserPreference(key: string, value: any): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO user_preferences (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value));
}

export function getUserPreferences(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM user_preferences').all() as any[];
  const prefs: Record<string, string> = {};
  for (const r of rows) {
    prefs[r.key] = r.value;
  }
  return prefs;
}

// --- Global Stats ---

export function getStats(degreeId = 'btech_cse') {
  const db = getDb();
  const totalEvents = (db.prepare('SELECT COUNT(*) as count FROM events').get() as any).count;
  const savedCount = (db.prepare('SELECT COUNT(*) as count FROM saved_events').get() as any).count;

  const degreeData = getDegreeRoadmap(degreeId);
  const overallStats = degreeData.overall_stats;

  return {
    total_events: totalEvents,
    saved_count: savedCount,
    total_tasks: overallStats.total_tasks,
    completed_tasks: overallStats.completed_tasks,
    progress_percent: overallStats.progress_percent,
    degree_id: degreeId
  };
}


// --- Student account operations ---
export interface StudentPublic { id: string; email: string; display_name: string; }
export function createStudent(email: string, displayName: string, passwordHash: string, passwordSalt: string): StudentPublic {
  const db = getDb(); const id = `stu-${crypto.randomUUID()}`;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO students (id,email,display_name,password_hash,password_salt) VALUES (?,?,?,?,?)').run(id,email,displayName,passwordHash,passwordSalt);
    db.prepare('INSERT INTO student_profiles (student_id) VALUES (?)').run(id);
    db.prepare('INSERT INTO student_settings (student_id) VALUES (?)').run(id);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return {id,email,display_name:displayName};
}
export function getStudentByEmail(email: string): any { return getDb().prepare('SELECT * FROM students WHERE email = ? COLLATE NOCASE').get(email) || null; }
export function getStudentPublic(id: string): StudentPublic | null {
  const row=getDb().prepare('SELECT id,email,display_name FROM students WHERE id=?').get(id) as any;
  if(row?.email?.endsWith('@phone.codemirchi.invalid'))row.email='';
  return row || null;
}
export function createStudentSession(tokenHash: string, studentId: string, expiresAt: number, provider='legacy'): void {
  getDb().prepare('INSERT INTO student_sessions(token_hash,student_id,expires_at,auth_provider) VALUES(?,?,?,?)').run(tokenHash,studentId,expiresAt,provider);
}
export function getStudentForSession(tokenHash: string): StudentPublic | null {
  const db=getDb(); const row=db.prepare(`SELECT s.id,s.email,s.display_name FROM student_sessions ss JOIN students s ON s.id=ss.student_id WHERE ss.token_hash=? AND ss.expires_at>? AND ss.auth_provider='google' AND s.email_verified_at IS NOT NULL`).get(tokenHash,Date.now()) as any;
  if (!row) db.prepare('DELETE FROM student_sessions WHERE token_hash=? OR expires_at<=?').run(tokenHash,Date.now());
  if(row?.email?.endsWith('@phone.codemirchi.invalid'))row.email='';
  return row || null;
}
export function deleteStudentSession(tokenHash: string): void { getDb().prepare('DELETE FROM student_sessions WHERE token_hash=?').run(tokenHash); }
export function getStudentProfile(studentId: string): any { return getDb().prepare('SELECT degree_id,year,semester,interests,goal,weekly_minutes FROM student_profiles WHERE student_id=?').get(studentId) || null; }
export function updateStudentName(studentId:string,name:string):StudentPublic|null { const db=getDb();db.prepare('UPDATE students SET display_name=? WHERE id=?').run(name,studentId);return getStudentPublic(studentId); }
export function getStudentSettings(studentId:string):any {
 const db=getDb();db.prepare('INSERT OR IGNORE INTO student_settings(student_id) VALUES(?)').run(studentId);
 const row=db.prepare('SELECT show_public_profile,daily_join_limit,analytics_opt_in FROM student_settings WHERE student_id=?').get(studentId) as any;
 return {show_public_profile:Boolean(row.show_public_profile),daily_join_limit:Number(row.daily_join_limit),analytics_opt_in:Boolean(row.analytics_opt_in)};
}
export function updateStudentSettings(studentId:string,settings:any):any {
 getDb().prepare('INSERT INTO student_settings(student_id,show_public_profile,daily_join_limit,analytics_opt_in,updated_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(student_id) DO UPDATE SET show_public_profile=excluded.show_public_profile,daily_join_limit=excluded.daily_join_limit,analytics_opt_in=excluded.analytics_opt_in,updated_at=CURRENT_TIMESTAMP').run(studentId,settings.show_public_profile?1:0,settings.daily_join_limit,settings.analytics_opt_in?1:0);
 return getStudentSettings(studentId);
}
export function getStudentDataExport(studentId:string):any {
 const db=getDb();
 return {exported_at:new Date().toISOString(),account:getStudentPublic(studentId),profile:getStudentProfile(studentId),settings:getStudentSettings(studentId),learning_progress:db.prepare('SELECT roadmap_id,node_id,status,updated_at FROM student_roadmap_nodes WHERE student_id=?').all(studentId),learning_settings:db.prepare('SELECT active_roadmap,weekly_minutes,focus_json FROM student_roadmap_settings WHERE student_id=?').get(studentId)||null,progress:getStudentProgress(studentId),saved_items:getStudentSavedItems(studentId),tracker_items:listStudentTrackerItems(studentId),team_activity:listStudentSquadRequests(studentId).map(({email,...row}:any)=>row),blocked_students:listStudentBlocks(studentId),sign_in_methods:db.prepare('SELECT provider,label FROM auth_identities WHERE student_id=?').all(studentId),calendar:db.prepare('SELECT title,date,category,url,notes,reminder_days FROM student_calendar WHERE student_id=?').all(studentId),completed_projects:db.prepare('SELECT * FROM student_completed_projects WHERE student_id=?').all(studentId),work_drafts:db.prepare('SELECT resume_text,portfolio_fields FROM student_work_drafts WHERE student_id=?').get(studentId)||null};
}
export function deleteStudentAccount(studentId:string):boolean { const db=getDb();return Boolean(db.prepare('DELETE FROM students WHERE id=?').run(studentId).changes); }
export function updateStudentProfile(studentId: string, profile: any): any {
  const db=getDb();
  db.prepare(`UPDATE student_profiles SET degree_id=?,year=?,semester=?,interests=?,goal=?,weekly_minutes=?,updated_at=CURRENT_TIMESTAMP WHERE student_id=?`).run(profile.degree_id,profile.year,profile.semester,JSON.stringify(profile.interests||[]),profile.goal,profile.weekly_minutes,studentId);
  return getStudentProfile(studentId);
}
export function getStudentProgress(studentId: string): Record<string,boolean> {
  const rows=getDb().prepare('SELECT task_id,completed FROM student_task_progress WHERE student_id=?').all(studentId) as any[];
  return Object.fromEntries(rows.map(r=>[r.task_id,Boolean(r.completed)]));
}
export function setStudentTaskProgress(studentId: string, taskId: string, completed: boolean): void {
  getDb().prepare(`INSERT INTO student_task_progress(student_id,task_id,completed) VALUES(?,?,?) ON CONFLICT(student_id,task_id) DO UPDATE SET completed=excluded.completed,updated_at=CURRENT_TIMESTAMP`).run(studentId,taskId,completed?1:0);
}
const STUDENT_ITEM_TABLES: Record<string,{table:string,column:string}>={event:{table:'events',column:'id'},opportunity:{table:'opportunities',column:'id'},project:{table:'projects',column:'id'}};
export function getStudentSavedItems(studentId: string): Record<string,string[]> {
  const rows=getDb().prepare('SELECT kind,item_id FROM student_saved_items WHERE student_id=? ORDER BY saved_at DESC').all(studentId) as any[];
  return {event:rows.filter(r=>r.kind==='event').map(r=>r.item_id),opportunity:rows.filter(r=>r.kind==='opportunity').map(r=>r.item_id),project:rows.filter(r=>r.kind==='project').map(r=>r.item_id)};
}
export function toggleStudentSavedItem(studentId:string,kind:string,itemId:string): boolean|null {
  const config=STUDENT_ITEM_TABLES[kind]; if(!config)return null; const db=getDb();
  if(!db.prepare(`SELECT 1 FROM ${config.table} WHERE ${config.column}=?`).get(itemId))return null;
  const exists=db.prepare('SELECT 1 FROM student_saved_items WHERE student_id=? AND kind=? AND item_id=?').get(studentId,kind,itemId);
  if(exists){db.prepare('DELETE FROM student_saved_items WHERE student_id=? AND kind=? AND item_id=?').run(studentId,kind,itemId);return false;}
  db.prepare('INSERT INTO student_saved_items(student_id,kind,item_id) VALUES(?,?,?)').run(studentId,kind,itemId);return true;
}
export function createStudentTrackerItem(studentId:string,item:any): string {
 const id=`track-${crypto.randomUUID()}`; getDb().prepare('INSERT INTO student_tracker_items(id,student_id,kind,title,status,due_date,notes) VALUES(?,?,?,?,?,?,?)').run(id,studentId,item.kind,item.title,item.status||'Planned',item.due_date||null,item.notes||''); return id;
}
export function listStudentTrackerItems(studentId:string): any[] { return getDb().prepare('SELECT id,kind,title,status,due_date,notes,created_at FROM student_tracker_items WHERE student_id=? ORDER BY COALESCE(due_date,created_at),created_at DESC').all(studentId) as any[]; }
export function listStudentBlocks(studentId:string):any[] {return getDb().prepare('SELECT b.blocked_student_id,s.display_name,b.created_at FROM student_blocks b JOIN students s ON s.id=b.blocked_student_id WHERE b.blocker_student_id=? ORDER BY b.created_at DESC').all(studentId) as any[];}
export function addStudentBlock(blockerId:string,blockedId:string):boolean {if(blockerId===blockedId||!getStudentPublic(blockedId))return false;getDb().prepare('INSERT OR IGNORE INTO student_blocks(blocker_student_id,blocked_student_id) VALUES(?,?)').run(blockerId,blockedId);return true;}
export function removeStudentBlock(blockerId:string,blockedId:string):boolean {return Boolean(getDb().prepare('DELETE FROM student_blocks WHERE blocker_student_id=? AND blocked_student_id=?').run(blockerId,blockedId).changes);}
export function isStudentBlockedBetween(a:string,b:string):boolean {return Boolean(getDb().prepare('SELECT 1 FROM student_blocks WHERE (blocker_student_id=? AND blocked_student_id=?) OR (blocker_student_id=? AND blocked_student_id=?)').get(a,b,b,a));}
export function countStudentJoinRequestsToday(studentId:string):number {return Number((getDb().prepare("SELECT COUNT(*) AS count FROM squad_join_requests WHERE student_id=? AND created_at>=date('now')").get(studentId) as any).count);}
export function createStudentSafetyReport(reporterId:string,reportedId:string|null,squadId:string|null,reason:string,details:string):string {
 const id=`safety-${crypto.randomUUID()}`;getDb().prepare('INSERT INTO student_safety_reports(id,reporter_student_id,reported_student_id,squad_id,reason,details) VALUES(?,?,?,?,?,?)').run(id,reporterId,reportedId,squadId,reason,details);return id;
}
export function recordAnonymousUsage(eventName:string,area:string):void {const db=getDb();db.prepare('INSERT INTO anonymous_usage_events(event_name,area) VALUES(?,?)').run(eventName,area);db.exec("DELETE FROM anonymous_usage_events WHERE created_at<datetime('now','-90 days')");}
export function getAnonymousUsageSummary():any[] {return getDb().prepare("SELECT area,event_name,COUNT(*) AS total,MAX(created_at) AS last_seen FROM anonymous_usage_events WHERE created_at>=datetime('now','-30 days') GROUP BY area,event_name ORDER BY total DESC,area").all() as any[];}
export function reportListing(kind:string,id:string,reason:string,details:string): string {
 const reportId=`report-${crypto.randomUUID()}`; getDb().prepare('INSERT INTO listing_reports(id,listing_kind,listing_id,reason,details) VALUES(?,?,?,?,?)').run(reportId,kind,id,reason,details); return reportId;
}
