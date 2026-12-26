'use strict';
const SUSPICIOUS_TLD=/\.(xyz|top|click|quest|live|site|online|fun|icu|bond|cfd|sbs)(\/|$)/i;
const SHORTENER=/(bit\.ly|tinyurl|t\.co|cutt\.ly|rb\.gy|shorturl|is\.gd)/i;
const DRAINER=/(connect (your )?wallet|claim (your )?(airdrop|reward|bonus)|free (mint|eth|sol|usdt)|double your|send \d|seed phrase|private key|validate (your )?wallet|sync (your )?wallet|wallet (verification|restore)|gas fee.*claim)/i;
const GIVEAWAY=/(giveaway|airdrop|free mint|whitelist.*claim|bonus.*claim|reward.*claim)/i;
const COMPLAINT=/(scam|rug ?pull|drainer|hacked|stolen|phishing|fake|impersonat|fraud|ponzi|exit scam)/i;
const num=v=>{const n=Number(String(v??'').replace(/[^0-9.]/g,''));return Number.isFinite(n)?n:0};
function pick(o,keys){for(const k of keys)if(o&&o[k]!==undefined&&o[k]!==null&&o[k]!=='')return o[k];return undefined}
function normalizeProfile(raw,handle){
  const p=raw||{};
  return {
    handle:String(pick(p,['handle','username','screenName','screen_name','userName'])||handle).replace(/^@/,''),
    name:String(pick(p,['name','displayName','fullName'])||''),
    bio:String(pick(p,['bio','description'])||''),
    followers:num(pick(p,['followers','followersCount','followerCount'])),
    following:num(pick(p,['following','followingCount'])),
    posts:num(pick(p,['posts','tweets','statusesCount','tweetsCount','postCount'])),
    verified:Boolean(pick(p,['verified','isVerified','blueVerified','isBlueVerified'])),
    createdAt:pick(p,['createdAt','accountCreated','created_at','joinedAt','accountCreatedAt'])||null,
    url:String(pick(p,['url','website','externalUrl','link'])||''),
    avatar:String(pick(p,['avatar','profilePicture','profileImageUrl','profile_image_url','image'])||''),
  };
}
function normalizeTweet(raw){
  const t=raw||{};const a=t.author||{};
  return {
    text:String(pick(t,['tweetText','text','fullText','content'])||''),
    createdAt:pick(t,['createdAt','created_at','date'])||null,
    likes:num(pick(t,['likes','likeCount','favorites'])),
    views:num(pick(t,['views','viewCount'])),
    url:String(pick(t,['url','tweetUrl','link'])||''),
    author:String(pick(a,['handle','username','screenName'])||pick(t,['authorHandle','username'])||'').replace(/^@/,''),
  };
}
function scoreAccount({handle,profile,tweets=[],mentions=[],now=new Date()}){
  const signals=[];let score=0;
  const add=(points,level,title,detail)=>{score+=points;signals.push({points,level,title,detail})};
  const h=handle.toLowerCase();
  if(/(support|official|airdrop|giveaway|claim|helpdesk|admin|team_|_team)/.test(h))
    add(18,'high','Handle smells like impersonation','Handle contains support/official/airdrop/claim-style words — the classic fake-account pattern.');
  if(/\d{3,}$/.test(h)||(h.match(/_/g)||[]).length>=2)
    add(8,'medium','Handle looks auto-generated','Trailing numbers or multiple underscores are common in throwaway impersonator accounts.');
  if(profile){
    if(!profile.verified)add(8,'medium','Not verified','No verification badge. Not proof of a scam, but one less identity anchor.');
    else add(-8,'good','Verified account','Verification badge present.');
    const ageDays=profile.createdAt?(now-new Date(profile.createdAt))/864e5:null;
    if(ageDays!==null&&Number.isFinite(ageDays)){
      if(ageDays<30)add(22,'high','Brand-new account',`Account is only ~${Math.max(0,Math.floor(ageDays))} days old.`);
      else if(ageDays<180)add(10,'medium','Young account',`Account is ~${Math.floor(ageDays)} days old.`);
      else add(-6,'good','Established account',`Account age ~${Math.floor(ageDays)} days.`);
    }
    if(profile.followers<500&&profile.following>profile.followers*3&&profile.following>300)
      add(12,'medium','Follow-farming ratio',`${profile.followers} followers vs ${profile.following} following.`);
    if(profile.followers>=50000)add(-6,'good','Large audience',`${profile.followers.toLocaleString()} followers.`);
    const bioLinks=(profile.bio+' '+profile.url);
    if(SUSPICIOUS_TLD.test(bioLinks))add(16,'high','Suspicious link domain','Bio/website uses a TLD heavily abused by drainer sites.');
    if(SHORTENER.test(profile.bio))add(8,'medium','Shortened link in bio','Shorteners hide the real destination. Never connect a wallet through one.');
    if(DRAINER.test(profile.bio))add(20,'high','Wallet-bait language in bio','Bio asks users to connect/claim/validate a wallet.');
    if(!profile.bio)add(5,'low','Empty bio','No bio to cross-check against the real project.');
  } else {
    add(15,'high','Profile not found','Mindcase returned no profile for this handle — it may not exist, be suspended, or be protected.');
  }
  const own=tweets.filter(t=>t.text);
  const drainerPosts=own.filter(t=>DRAINER.test(t.text));
  const giveawayPosts=own.filter(t=>GIVEAWAY.test(t.text));
  if(drainerPosts.length)add(Math.min(30,12+drainerPosts.length*6),'high','Wallet-bait posts',`${drainerPosts.length} recent post(s) push connect/claim/validate-wallet actions.`);
  else if(giveawayPosts.length>=3)add(12,'medium','Giveaway-heavy feed',`${giveawayPosts.length} of ${own.length} recent posts are giveaway/airdrop bait.`);
  const linkPosts=own.filter(t=>SUSPICIOUS_TLD.test(t.text));
  if(linkPosts.length)add(15,'high','Posts link to suspicious domains',`${linkPosts.length} recent post(s) link to high-abuse TLDs.`);
  const complaints=mentions.filter(t=>COMPLAINT.test(t.text)&&t.author.toLowerCase()!==h);
  if(complaints.length>=3)add(20,'high','Community scam complaints',`${complaints.length} recent mentions call this account a scam/rug/drainer.`);
  else if(complaints.length)add(8,'medium','Some scam complaints',`${complaints.length} recent mention(s) raise scam/fraud concerns.`);
  if(own.length&&!drainerPosts.length&&!linkPosts.length)add(-5,'good','No wallet-bait in recent posts',`Checked ${own.length} recent posts.`);
  score=Math.max(0,Math.min(100,Math.round(score)));
  const verdict=score>=60?'HIGH RISK — do not connect your wallet':score>=35?'CAUTION — verify through official channels':score>=15?'LOW-MEDIUM — still double-check links':'LOW RISK — no major red flags found';
  const level=score>=60?'high':score>=35?'medium':score>=15?'low':'good';
  return {score,verdict,level,signals:signals.sort((a,b)=>b.points-a.points),
    evidence:{drainerPosts:drainerPosts.slice(0,3),complaints:complaints.slice(0,3)},
    counts:{postsChecked:own.length,mentionsChecked:mentions.length,complaints:complaints.length}};
}
module.exports={scoreAccount,normalizeProfile,normalizeTweet};
