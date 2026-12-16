import {productionProblems} from '../server/config.js';
import {getDb} from '../server/db.js';
import {digest} from '../server/security.js';
const errors=productionProblems();
const d=getDb();
if(!process.env.ADMIN_TOTP_SECRET||!d.prepare('SELECT 1 FROM admin_mfa_state WHERE fingerprint=?').get(digest(process.env.ADMIN_TOTP_SECRET)))errors.push('Complete one administrator sign-in using your authenticator app.');
const integrity=d.prepare('PRAGMA integrity_check').get() as any;
if(integrity.integrity_check!=='ok')errors.push('Database integrity check failed.');
d.close();
if(errors.length){console.error('Launch checks need attention:\n'+errors.map(x=>'• '+x).join('\n'));process.exitCode=1;}
else console.log('Local launch configuration and database checks passed. Verify public HTTPS, Google callback, and backup restoration on the deployed host before launch.');
