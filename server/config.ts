import path from 'node:path';
try { process.loadEnvFile(path.resolve(process.cwd(), '.env')); } catch (error: any) {
  if (error.code !== 'ENOENT') throw error;
}
export const production = process.env.NODE_ENV === 'production';
export const dataPath = path.resolve(process.env.DATABASE_PATH || 'launchpad.db');
export function productionProblems(): string[] {
  const problems: string[] = [];
  let origin: URL | undefined;
  try { origin = new URL(process.env.PUBLIC_ORIGIN || ''); } catch {}
  if (!origin || origin.protocol !== 'https:' || origin.origin !== process.env.PUBLIC_ORIGIN || /^(localhost|127\.|\[::1\])/.test(origin.hostname) || origin.hostname.endsWith('.example')) problems.push('PUBLIC_ORIGIN must be your exact public HTTPS origin.');
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) problems.push('Google OAuth credentials are required for student sign-in.');
  if (!process.env.ADMIN_API_KEY || process.env.ADMIN_API_KEY.length < 32 || /replace|example|test/i.test(process.env.ADMIN_API_KEY)) problems.push('ADMIN_API_KEY must be a strong private secret of at least 32 characters.');
  if (!/^[A-Z2-7]{32,}$/.test(process.env.ADMIN_TOTP_SECRET || '')) problems.push('Set up the administrator authenticator with npm run admin:setup.');
  if (!/^(0|1|2)$/.test(process.env.TRUST_PROXY || '')) problems.push('Set TRUST_PROXY explicitly to the number of trusted reverse proxies (0, 1 or 2).');
  if (!process.env.DATABASE_PATH || !path.isAbsolute(process.env.DATABASE_PATH)) problems.push('DATABASE_PATH must point to an absolute path on persistent storage.');
  if (!process.env.BACKUP_DIR || !path.isAbsolute(process.env.BACKUP_DIR)) problems.push('BACKUP_DIR must point to an absolute private backup directory.');
  return problems;
}
