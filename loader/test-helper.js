// Throwaway key made on every run, for loader/test.js only. Never the real signing key.
const fs=require('fs'),c=require('crypto');const R=require('path').join(__dirname,'..')+'/';
const {publicKey,privateKey}=c.generateKeyPairSync('rsa',{modulusLength:3072});
const n=Buffer.from(publicKey.export({format:'jwk'}).n,'base64url').toString('hex');
const src=fs.readFileSync(R+'twitch-adblock.js','utf8');const code=src.slice(src.indexOf('\n')+1).replace(/\n+$/,'')+'\n';
const sign=(num,t)=>`divine-intellect ${num} ${c.sign('sha256',Buffer.from(`divine-intellect ${num}\n${t}`),privateKey).toString('hex')}\n${t}`;
const tpl=fs.readFileSync(R+'loader/loader.js','utf8');
const mk=(b)=>tpl.replace('__MODULUS__',()=>n).replace('__NUMBER__','1').replace('__BUILT_IN__\n',()=>b);
module.exports={sign,mk,code};
