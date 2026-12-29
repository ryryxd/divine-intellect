const vm=require('vm'),{sign,mk,code}=require('./test-helper.js');let bad=0;
async function run(store,remote,host='www.twitch.tv',status=200){
 const ls=new Map(Object.entries(store)),logs=[],ran=[];let t=[],reqs=0;
 const w={frameElement:null,fetch:async()=>{reqs++;return{ok:status==200,status,text:async()=>remote}}};
 const ctx=vm.createContext({window:w,document:{location:{hostname:host,pathname:'/x'}},console:{log:(x)=>logs.push(x)},TextEncoder,ran,setTimeout:(f)=>t.push(f),localStorage:{getItem:k=>ls.has(k)?ls.get(k):null,setItem:(k,v)=>ls.set(k,v)}});
 vm.runInContext(mk("ran.push('builtin');\n").split('\n').slice(1).join('\n'),ctx);
 for(const f of t)f();await new Promise(r=>setTimeout(r,60));
 return{ran:ran.join(),saved:ls.get('divineIntellectRelease'),reqs,logs};}
const ok=(n,c,x)=>{console.log((c?'ok   ':'FAIL ')+n);if(!c){bad++;console.log(x)}};
(async()=>{
 const S='divineIntellectRelease',C='divineIntellectChecked';const J=(k)=>`ran.push('${k} \u2014 é');\n`;
 const r2=sign(2,J('v2')),r3=sign(3,J('v3'));let r;
 r=await run({},r2);ok('first visit runs built-in, saves signed release',r.ran=='builtin'&&r.saved==r2,r);
 r=await run({[S]:r2},r2);ok('stored signed release runs',r.ran=='v2 — é',r);
 r=await run({[S]:r2},r3);ok('newer release replaces older',r.saved==r3,r);
 r=await run({[S]:r3},r2);ok('older signed release cannot roll back',r.saved==r3&&r.ran.startsWith('v3'),r);
 const evil=r2.replace("v2","ev");r=await run({},evil);ok('altered release is refused',!r.saved&&r.logs.some(l=>/REFUSED/.test(l)),r);
 r=await run({[S]:evil},r2);ok('altered stored copy never runs',r.ran=='builtin',r);
 r=await run({[S]:r2.replace('intellect 2 ','intellect 9 ')},'');ok('changed number is refused',r.ran=='builtin',r);
 const other=require('crypto').generateKeyPairSync('rsa',{modulusLength:3072}).privateKey;
 const forged=`divine-intellect 5 ${require('crypto').sign('sha256',Buffer.from('divine-intellect 5\n'+J('evil')),other).toString('hex')}\n${J('evil')}`;
 r=await run({},forged);ok('another key is refused',!r.saved,r);
 for(const s of ['0'.repeat(768),'0'.repeat(767)+'1','f'.repeat(768)]){r=await run({},`divine-intellect 5 ${s}\nx`);ok('degenerate signature refused',!r.saved,r);}
 r=await run({},'',undefined,404);ok('deleted repository: built-in keeps running',r.ran=='builtin'&&!r.saved,r);
 r=await run({[S]:r2,[C]:String(Date.now())},r3);ok('checks at most every 30 min',r.reqs==0,r);
 r=await run({[S]:r2,[C]:String(Date.now()+9e9)},r3);ok('future timestamp cannot stop checks',r.reqs==1,r);
 r=await run({},r2,'evil.com');ok('does nothing off twitch.tv',!r.ran&&!r.reqs,r);
 const big=sign(7,code);const t=performance.now();r=await run({[S]:big.replace(/.\n$/,'!\n')},big);console.log('full-size verify, ms incl. overhead',(performance.now()-t-60).toFixed(0));ok('full-size release verifies',r.saved==big,r.logs);
 process.exit(bad?1:0);
})();
