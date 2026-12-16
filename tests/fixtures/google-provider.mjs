// Loaded only by the isolated test child. Never imported by application code.
import crypto from 'node:crypto';
const keys=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk=keys.publicKey.export({format:'jwk'});jwk.kid='isolated-test';
const original=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
  if(String(input)==='https://www.googleapis.com/oauth2/v3/certs')return new Response(JSON.stringify({keys:[jwk]}));
  if(String(input)==='https://oauth2.googleapis.com/token'){
    const code=new URLSearchParams(options.body).get('code');
    const requested=JSON.parse(Buffer.from(code,'base64url').toString());
    const header=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url');
    const body=Buffer.from(JSON.stringify({iss:'https://accounts.google.com',aud:'isolated-client',exp:Date.now()/1000+120,iat:Date.now()/1000,email_verified:true,...requested})).toString('base64url');
    return new Response(JSON.stringify({id_token:header+'.'+body+'.'+crypto.sign('RSA-SHA256',Buffer.from(header+'.'+body),keys.privateKey).toString('base64url')}));
  }
  return original(input,options);
};
