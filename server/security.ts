import crypto from 'node:crypto';
import type {Request, Response, NextFunction} from 'express';
import {getDb} from './db.js';
import {production} from './config.js';

export const digest = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
export function constantEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(Buffer.from(digest(a),'hex'),Buffer.from(digest(b),'hex'));
}
export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  const nonce=crypto.randomBytes(24).toString('base64');res.locals.cspNonce=nonce;
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", `script-src 'nonce-${nonce}' 'strict-dynamic' 'self' https://esm.sh`, "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:", "connect-src 'self' https://esm.sh", "worker-src 'self' blob:",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "frame-src 'none'",
    ...(production?["upgrade-insecure-requests"]:[])
  ].join('; '));
  res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(production)res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  next();
}
// Persist counters across restarts. SQLite deployments must run one application instance.
export function rateLimit(max: number, seconds: number, scope?: string) {
  return (req: Request,res: Response,next: NextFunction)=>{
    const d=getDb(),now=Date.now(),key=digest(`${req.ip}:${req.method}:${scope || req.baseUrl+(req.route?.path || req.path)}`);
    d.prepare('DELETE FROM request_limits WHERE expires_at<=?').run(now);
    const result=d.prepare(`INSERT INTO request_limits(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count,expires_at`).get(key,now+seconds*1000) as any;
    if(result.count>max){const retry=Math.max(1,Math.ceil((result.expires_at-now)/1000));res.setHeader('Retry-After',String(retry));res.status(429).json({error:'Too many requests. Please try again later.',retry_after_seconds:retry});return;}
    next();
  };
}
export function secureCookie(req: Request) {return production || req.secure;}
function decodeBase32(secret: string): Buffer {
  if(!/^[A-Z2-7]+$/.test(secret))throw new Error('Invalid authenticator configuration');
  let bits=0,value=0;const bytes:number[]=[];
  for(const c of secret){value=(value<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);bits+=5;if(bits>=8){bytes.push((value>>>(bits-8))&255);bits-=8;}}
  return Buffer.from(bytes);
}
// RFC 6238 / RFC 4226, SHA-1, 30-second periods, compatible with authenticator apps.
export function totp(secret: string, step: number, digits=6): string {
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
  const hmac=crypto.createHmac('sha1',decodeBase32(secret)).update(counter).digest(),offset=hmac[19]&15;
  return String((hmac.readUInt32BE(offset)&0x7fffffff)%(10**digits)).padStart(digits,'0');
}
export function consumeAdminCode(code: unknown, now=Date.now()): boolean {
  const secret=process.env.ADMIN_TOTP_SECRET || '';
  if(!/^[A-Z2-7]{32,}$/.test(secret)||typeof code!=='string'||!/^\d{6}$/.test(code))return false;
  const step=Math.floor(now/30000),match=[step,step-1,step+1].find(s=>constantEqual(totp(secret,s),code));
  if(match===undefined)return false;
  // A conditional atomic write prevents concurrent requests from reusing the same code.
  return Boolean(getDb().prepare(`INSERT INTO admin_mfa_state(fingerprint,last_step) VALUES(?,?) ON CONFLICT(fingerprint) DO UPDATE SET last_step=excluded.last_step WHERE last_step<excluded.last_step`).run(digest(secret),match).changes);
}
export const adminFingerprint = (key: string) => digest(key+':'+(process.env.ADMIN_TOTP_SECRET||''));
