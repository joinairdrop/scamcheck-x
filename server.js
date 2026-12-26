'use strict';
const http=require('http');const fs=require('fs');const path=require('path');
const {scoreAccount,normalizeProfile,normalizeTweet}=require('./lib/score');
const PORT=process.env.PORT||3000;
const KEY=process.env.MINDCASE_API_KEY||'';
const cache=new Map();const hits=new Map();let checks=0;
const DEMO={
  'freeclaim_99':{profile:{handle:'freeclaim_99',name:'ETH Giveaway Official',bio:'Claim your free ETH airdrop! Connect wallet to validate 👉 bit.ly/claim-now',followers:212,following:1893,posts:47,verified:false,createdAt:new Date(Date.now()-6*864e5).toISOString(),url:'https://eth-claim.xyz'},
    tweets:[{text:'🚨 FREE AIRDROP! Connect your wallet and claim your reward before it expires! eth-claim.xyz',author:'freeclaim_99'},{text:'Double your ETH event is live, send 0.1 get 0.2 back!',author:'freeclaim_99'}],
    mentions:[{text:'@freeclaim_99 is a scam drainer, stole my funds',author:'victim1'},{text:'warning fake giveaway impersonator @freeclaim_99',author:'victim2'},{text:'rug pull phishing account do not connect',author:'victim3'}]},
  'ethereum':{profile:{handle:'ethereum',name:'Ethereum',bio:'The community-run technology powering the cryptocurrency ether (ETH) and thousands of decentralized applications.',followers:3400000,following:12,posts:5200,verified:true,createdAt:'2014-01-01T00:00:00Z',url:'https://ethereum.org'},
    tweets:[{text:'Protocol updates and research notes from the Ethereum ecosystem.',author:'ethereum'}],mentions:[]}
};
function extractRows(data){
  if(Array.isArray(data))return data;
  if(!data||typeof data!=='object')return [];
  for(const k of ['data','results','rows','items','output','records'])if(Array.isArray(data[k]))return data[k];
  for(const v of Object.values(data)){const r=extractRows(v);if(r.length)return r}
  return [];
}
async function mindcase(endpoint,params,timeoutMs=45000){
  const res=await fetch(`https://api.mindcase.co/v1/data/${endpoint}/run?wait=true`,{
    method:'POST',headers:{Authorization:`Bearer ${KEY}`,'Content-Type':'application/json'},
    body:JSON.stringify({params}),signal:AbortSignal.timeout(timeoutMs)});
  if(!res.ok)throw new Error(`Mindcase ${endpoint} HTTP ${res.status}`);
  return extractRows(await res.json());
}
const settledRows=r=>r.status==='fulfilled'?r.value:null;
async function checkHandle(handle){
  const cached=cache.get(handle);
  const ttl=cached&&cached.data.warnings&&cached.data.warnings.length?2*60e3:10*60e3;
  if(cached&&Date.now()-cached.at<ttl)return {...cached.data,cached:true};
  let profile,tweets,mentions,demo=false;const warnings=[];
  if(KEY){
    // Mentions search is the slowest lane (53s observed for a no-result query),
    // so it gets a short leash and must never sink the whole check.
    const [profilesR,ownR,mentR]=await Promise.allSettled([
      mindcase('twitter/profiles',{inputs:[handle],maxResults:1},45000),
      mindcase('twitter/tweets',{inputs:handle,maxResults:20},45000),
      mindcase('twitter/tweets',{query:`@${handle} (scam OR rug OR drainer OR phishing OR fake) -from:${handle}`,maxResults:10},20000),
    ]);
    const profiles=settledRows(profilesR),own=settledRows(ownR),ment=settledRows(mentR);
    if(!profiles&&!own)throw new Error('Mindcase profile and posts both unavailable');
    if(!profiles)warnings.push('Profile lookup timed out; profile signals use post author data.');
    if(!own)warnings.push('Recent posts could not be loaded; score uses profile and mentions only.');
    if(!ment)warnings.push('Community-mention search timed out; complaints were not checked this time.');
    profile=profiles&&profiles.length?normalizeProfile(profiles[0],handle)
      :own&&own.length&&own[0].author?normalizeProfile(own[0].author,handle):null;
    tweets=(own||[]).map(normalizeTweet);mentions=(ment||[]).map(normalizeTweet);
  }else{
    demo=true;const d=DEMO[handle.toLowerCase()]||DEMO['freeclaim_99'];
    profile=normalizeProfile(d.profile,handle);tweets=d.tweets.map(normalizeTweet);mentions=d.mentions.map(normalizeTweet);
  }
  const result={handle,profile,demo,warnings,checkedAt:new Date().toISOString(),...scoreAccount({handle,profile,tweets,mentions})};
  cache.set(handle,{at:Date.now(),data:result});checks++;
  return result;
}
function send(res,code,type,body){res.writeHead(code,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'});res.end(body)}
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname==='/healthz')return send(res,200,'application/json',JSON.stringify({ok:true,live:Boolean(KEY)}));
  if(url.pathname==='/api/stats')return send(res,200,'application/json',JSON.stringify({checks,live:Boolean(KEY)}));
  if(url.pathname==='/api/check'){
    const ip=req.headers['x-forwarded-for']?.split(',')[0]||req.socket.remoteAddress;
    const now=Date.now();const arr=(hits.get(ip)||[]).filter(t=>now-t<60e3);
    if(arr.length>=10)return send(res,429,'application/json',JSON.stringify({error:'Rate limit: max 10 checks/minute. Try again shortly.'}));
    arr.push(now);hits.set(ip,arr);
    const handle=(url.searchParams.get('handle')||'').trim().replace(/^@/,'').replace(/^https?:\/\/(x|twitter)\.com\//i,'').split(/[/?#]/)[0];
    if(!/^[A-Za-z0-9_]{1,15}$/.test(handle))return send(res,400,'application/json',JSON.stringify({error:'Enter a valid X handle (letters, numbers, underscore, max 15).'}));
    try{return send(res,200,'application/json',JSON.stringify(await checkHandle(handle)))}
    catch(e){return send(res,502,'application/json',JSON.stringify({error:'Data provider error. Try again in a minute.',detail:String(e.message||e)}))}
  }
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const full=path.join(__dirname,'public',file);
  if(!full.startsWith(path.join(__dirname,'public'))||!fs.existsSync(full))return send(res,404,'text/plain','Not found');
  const type=full.endsWith('.html')?'text/html; charset=utf-8':full.endsWith('.js')?'text/javascript':full.endsWith('.css')?'text/css':'application/octet-stream';
  send(res,200,type,fs.readFileSync(full));
});
if(require.main===module)server.listen(PORT,()=>console.log(`ScamCheck X on :${PORT} (${KEY?'LIVE Mindcase':'DEMO mode — set MINDCASE_API_KEY'})`));
module.exports={server,extractRows};
