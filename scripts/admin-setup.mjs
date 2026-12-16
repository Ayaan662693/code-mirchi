import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
try{process.loadEnvFile('.env');}catch(error){if(error.code!=='ENOENT')throw error;}
const envPath=path.resolve('.env');
let content=fs.existsSync(envPath)?fs.readFileSync(envPath,'utf8'):'';
function put(key,value){const line=new RegExp('^'+key+'=.*$','m');content=line.test(content)?content.replace(line,key+'='+value):content+'\n'+key+'='+value;}
function base32(bytes){let bits=0,value=0,out='';for(const b of bytes){value=(value<<8)|b;bits+=8;while(bits>=5){out+='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value>>>(bits-5))&31];bits-=5;}}return out;}
const secret=process.env.ADMIN_TOTP_SECRET||base32(crypto.randomBytes(20));
if(!/^[A-Z2-7]{32,}$/.test(secret))throw new Error('Invalid ADMIN_TOTP_SECRET; correct it privately before setup.');
put('ADMIN_TOTP_SECRET',secret);
if(!process.env.ADMIN_API_KEY||process.env.ADMIN_API_KEY.length<32||/replace|example|test/i.test(process.env.ADMIN_API_KEY))put('ADMIN_API_KEY',crypto.randomBytes(32).toString('base64url'));
fs.writeFileSync(envPath,content.trim()+'\n',{mode:0o600});fs.chmodSync(envPath,0o600);
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'code-mirchi-admin-'));fs.chmodSync(folder,0o700);
const uri='otpauth://totp/Code%20Mirchi:Administrator?'+new URLSearchParams({secret,issuer:'Code Mirchi',algorithm:'SHA1',digits:'6',period:'30'});
const svg=await QRCode.toString(uri,{type:'svg',margin:2,width:240});
const file=path.join(folder,'authenticator-setup.html');
fs.writeFileSync(file,`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Code Mirchi administrator setup</title><style>body{max-width:540px;margin:48px auto;padding:24px;font:18px system-ui;line-height:1.5}svg{width:240px}code{overflow-wrap:anywhere}</style><h1>Protect your administrator account</h1><p>Scan this QR code using your own authenticator app. Keep this page private.</p>${svg}<p>Or enter this setup key manually:</p><code>${secret}</code><p>Then open Code Mirchi → My account → Admin and enter your existing administrator access key and the six-digit code from your app.</p><p>Delete this temporary setup page after enrollment. Store the authenticator recovery information securely. It grants the second factor for admin access.</p></html>`,{mode:0o600});
console.log('Private authenticator setup page: '+file+'\nThe administrator secrets remain in your private .env. Do not commit or share that file.');
