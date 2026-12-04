'use strict';
// Native HubDeck plugin. Node 22+; no npm dependencies.
const contexts = new Map();
const artCache = new Map();
const {audio,stopAudio}=require('./audio.js');
const seekCache = new Map();
const playbackStates = new Map();
const palette = { green:'#1ed760', white:'#ffffff', red:'#ff405d', blue:'#58b7ff' };
const xml = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const short = (x,n) => { const a = Array.from(String(x ?? '')); return a.length > n ? a.slice(0,n-1).join('')+'…' : a.join(''); };
const portOf = s => {const n=Number(s?.port);return Number.isInteger(n)&&n>0&&n<65536?n:26538;};
const uri = svg => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
function render(song, art, settings = {}, offline = false) {
  const duration=Number(song?.songDuration), elapsed=Number(song?.elapsedSeconds);
  const p=duration>0&&Number.isFinite(elapsed)?Math.max(0,Math.min(1,elapsed/duration)):0;
  const ring = settings.progress !== 'off';
  const raw=String(settings.ringColor ?? '').trim();
  const hex=raw.replace(/^#/, '');
  const custom=/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)
    ? '#'+(hex.length===3?hex.split('').map(c=>c+c).join(''):hex)
    : palette.green;
  const color=settings.progress==='custom'?custom:(Object.hasOwn(palette,settings.progress)?palette[settings.progress]:palette.green);
  let b='<rect width="240" height="240" fill="#090b0e"/>';
  if(art) b+=`<image href="${art}" x="0" y="0" width="240" height="240" preserveAspectRatio="xMidYMid slice"/>`;
  else b+=`<circle cx="120" cy="120" r="62" fill="#20252b"/><path d="M106 145V88l47-10v55" fill="none" stroke="#a1a1aa" stroke-width="9" stroke-linejoin="round"/><ellipse cx="94" cy="145" rx="16" ry="11" fill="#a1a1aa"/><ellipse cx="141" cy="133" rx="16" ry="11" fill="#a1a1aa"/>`;
  if(offline || !song) {
    b+='<rect x="35" y="151" width="170" height="30" rx="15" fill="#000" fill-opacity=".85"/>';
    b+=`<text x="120" y="171" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="#fff">${offline?'Pear offline':'Nothing playing'}</text>`;
  } else if (settings.text && settings.text !== 'off') {
    const both=settings.text==='both';
    b+=`<rect x="31" y="${both?137:149}" width="178" height="${both?48:29}" rx="12" fill="#000" fill-opacity=".76"/>`;
    b+=`<text x="120" y="${both?155:168}" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" font-weight="bold" fill="#fff">${xml(short(song.title,19))}</text>`;
    if(both)b+=`<text x="120" y="174" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#eee">${xml(short(song.artist,23))}</text>`;
  }
  if(song?.isPaused) b+='<circle cx="120" cy="120" r="24" fill="#000" fill-opacity=".66"/><path d="M112 108v24m16-24v24" stroke="#fff" stroke-width="7" stroke-linecap="round"/>';
  if(ring){
    // Radius 108 plus 4px half-stroke stays 8px inside the physical circle.
    b+='<circle cx="120" cy="120" r="108" fill="none" stroke="#000" stroke-opacity=".8" stroke-width="12"/><circle cx="120" cy="120" r="108" fill="none" stroke="#fff" stroke-opacity=".30" stroke-width="7"/>';
    if(p>=.999999)b+=`<circle cx="120" cy="120" r="108" fill="none" stroke="${color}" stroke-width="7"/>`;
    else if(p>0){const a=2*Math.PI*p;const x=120+108*Math.sin(a),y=120-108*Math.cos(a);b+=`<path d="M120 12 A108 108 0 ${p>.5?1:0} 1 ${x.toFixed(3)} ${y.toFixed(3)}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round"/>`;}
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="240" height="240" viewBox="0 0 240 240">${b}</svg>`);
}
async function getArt(url) {
  if(!url || !/^https:\/\//i.test(url))return null;
  if(artCache.has(url))return artCache.get(url);
  try {
    const r=await fetch(url,{signal:AbortSignal.timeout(4500)});
    if(!r.ok)return null;
    const type=(r.headers.get('content-type')||'').split(';')[0].toLowerCase();
    if(!['image/jpeg','image/png','image/webp'].includes(type))return null;
    if(Number(r.headers.get('content-length'))>600000)return null;
    const chunks=[];let total=0;
    for await(const chunk of r.body){total+=chunk.length;if(total>600000)return null;chunks.push(Buffer.from(chunk));}
    const a=`data:${type};base64,${Buffer.concat(chunks).toString('base64')}`;
    artCache.set(url,a);if(artCache.size>4)artCache.delete(artCache.keys().next().value);return a;
  }catch{return null;}
}
async function getSong(port){
  const r=await fetch(`http://127.0.0.1:${port}/api/v1/song`,{signal:AbortSignal.timeout(2500)});
  if(!r.ok)throw Error(`Pear HTTP ${r.status}`);
  if(r.status===204)return null;
  const s=await r.text();return s?JSON.parse(s):null;
}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const number=(n,d,min,max)=>Number.isFinite(Number(n))&&n!==''&&n!=null?clamp(Number(n),min,max):d;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const names={'toggle-play':'Play / Pause',play:'Play',pause:'Pause',next:'Next',previous:'Previous',restart:'Restart','volume-up':'Volume +','volume-down':'Volume −','volume-set':'Set Volume','toggle-mute':'Mute',shuffle:'Shuffle',repeat:'Repeat',playlist:'Playlist',track:'Track',none:'No action'};
const glyphs={'toggle-play':'▶',play:'▶',pause:'Ⅱ',next:'»|',previous:'|«',restart:'↺','volume-up':'+','volume-down':'−','volume-set':'VOL','toggle-mute':'×',shuffle:'⇄',repeat:'↻',playlist:'≡',track:'♫',none:'·'};
const aid=a=>String(a||'').split('/').pop();
const isDisplay=a=>a==='now-playing'||a==='square-now-playing';
const isVisual=a=>a!=='rotation'&&a!=='volume-fader';
const removed=new Set(['like','dislike','forward','back']);
const pressOf=(a,s)=>{const x=isDisplay(a)||a==='control'?(s.pressAction||'toggle-play'):a;return removed.has(x)?'none':x;};
const volumeStep=s=>Math.round(number(s.volumeStep,5,1,25));
const seekStep=s=>Math.round(number(s.seekStep,10,1,120));
async function api(port,path,method='GET',body){
 const r=await fetch(`http://127.0.0.1:${port}/api/v1/${path}`,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),signal:AbortSignal.timeout(3500)});
 if(!r.ok){const e=Error(`${path}: HTTP ${r.status}`);e.status=r.status;throw e;}
 if(r.status===204)return null;const t=await r.text();return t?JSON.parse(t):null;
}
// Windows Core Audio session controls, not Pear's internal player volume.
const volumeAction=a=>a.startsWith('volume-')||a==='toggle-mute';
const processOf=s=>String(s?.audioProcess||'').trim();
function volumeValue(v){if(typeof v?.state!=='number'||!Number.isFinite(v.state))throw Error('Volume unavailable');return clamp(v.state,0,100);}
async function writeVolume(port,s,delta,absolute){const v=await audio(absolute===undefined?'adjust':'set',absolute===undefined?delta:absolute,processOf(s));return Math.round(volumeValue(v));}
function trackKey(song){return song?.videoId||song?.url||song?.title||'';}
// Pear can report a short pause or no song while switching tracks. Debounce only
// the display state; transport and seeking still use the actual API readings.
function markTransition(port,now=Date.now()){
 const st=playbackStates.get(port)||{track:'',pausedSince:null,last:null,lastAt:0};
 st.pausedSince=null;st.suppressUntil=now+2200;playbackStates.set(port,st);
}
function smoothSong(port,song,now=Date.now()){
 let st=playbackStates.get(port);
 if(!st){st={track:trackKey(song),pausedSince:null,suppressUntil:0,last:null,lastAt:0};playbackStates.set(port,st);}
 if(!song){st.pausedSince=null;st.suppressUntil=now+2200;return st.last&&now-st.lastAt<2200?{...st.last,isPaused:false}:null;}
 const track=trackKey(song);
 if(track!==st.track){st.track=track;st.pausedSince=null;st.suppressUntil=now+2200;}
 if(song.isPaused===true){if(st.pausedSince===null)st.pausedSince=now;}
 else st.pausedSince=null;
 const visiblePause=st.pausedSince!==null&&now-st.pausedSince>=1500&&now>=st.suppressUntil;
 st.last=song;st.lastAt=now;
 return {...song,isPaused:visiblePause};
}

function predictedSong(port,song){const c=seekCache.get(port);if(!c||!song||trackKey(song)!==c.track||Date.now()>c.until){if(c)seekCache.delete(port);return song;}const elapsed=clamp(c.target+(song.isPaused?0:(Date.now()-c.time)/1000),0,Number(song.songDuration)||0);return {...song,elapsedSeconds:elapsed};}
async function seekBy(port,delta){const song=await getSong(port);const duration=Number(song?.songDuration);if(!song||!Number.isFinite(duration)||duration<=0)throw Error('No seekable track');const base=Number(predictedSong(port,song).elapsedSeconds)||0;const target=clamp(Math.round(base+delta),0,Math.max(0,duration-1));await api(port,'seek-to','POST',{seconds:target});const now=Date.now();seekCache.set(port,{track:trackKey(song),target,time:now,until:now+1600});}
function videoId(raw){const s=String(raw||'').trim();if(/^[\w-]{11}$/.test(s))return s;try{const u=new URL(s);if(['www.youtube.com','youtube.com','music.youtube.com','m.youtube.com'].includes(u.hostname)){const v=u.searchParams.get('v');if(/^[\w-]{11}$/.test(v||''))return v;}if(u.hostname==='youtu.be'&&/^[\w-]{11}$/.test(u.pathname.slice(1)))return u.pathname.slice(1);}catch{}throw Error('Invalid track ID or URL');}
function playlistId(raw){let s=String(raw||'').trim();try{const u=new URL(s);if(!['www.youtube.com','youtube.com','music.youtube.com','m.youtube.com'].includes(u.hostname))throw Error();s=u.searchParams.get('list')||'';}catch{if(s.includes('://'))throw Error('Invalid playlist URL');}if(!/^[\w-]{2,160}$/.test(s))throw Error('Enter a playlist ID or URL');return s;}
// Playlist metadata is resolved before modifying the queue. No media is downloaded.
const {resolvePlaylist:lookupPlaylist,scanPlaylist,assignedJson,shuffled}=require('./playlist.js');
// Cache only the unshuffled metadata, never a playback order. Manual IDs always
// bypass the cache. Refresh after 60 seconds to pick up playlist edits.
const playlistCache=new Map();
async function resolvePlaylist(s){
 if(String(s.trackIds||'').trim())return lookupPlaylist(s,{videoId,playlistId});
 const key=playlistId(s.playlistId);
 const cached=playlistCache.get(key);if(cached&&Date.now()<cached.until)return [...cached.ids];
 const ids=await lookupPlaylist(s,{videoId,playlistId});
 playlistCache.delete(key);playlistCache.set(key,{ids:[...ids],until:Date.now()+60000});
 while(playlistCache.size>16)playlistCache.delete(playlistCache.keys().next().value);
 return ids;
}
function queueItems(q){return Array.isArray(q?.items)?q.items:[];}
function queueRenderer(x){return x?.playlistPanelVideoRenderer||x?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;}
function queueId(items,index){return queueRenderer(items[index])?.videoId;}
function activeIndex(items){return items.findIndex(x=>queueRenderer(x)?.selected===true);}
async function waitFor(check,ms=3500){const end=Date.now()+ms;do{const result=await check();if(result)return result;await sleep(80);}while(Date.now()<end);return null;}
function countVideo(items,id){return items.filter(x=>queueRenderer(x)?.videoId===id).length;}
function countVideos(items){const counts=new Map();for(const x of items){const id=queueRenderer(x)?.videoId;if(id)counts.set(id,(counts.get(id)||0)+1);}return counts;}
const QUEUE_SPEEDS=[1,2,4,8,10,12];
function queueConcurrency(s,remaining){
 // Both playlist modes share the same bounded concurrent insertion path.
 // Normalize saved legacy numeric settings to the nearest available preset.
 const fallback=s.queueSpeed==='safe'?1:4;
 const requested=number(s.queueConcurrency,fallback,1,12);
 const n=QUEUE_SPEEDS.reduce((best,v)=>Math.abs(v-requested)<Math.abs(best-requested)?v:best,1);
 return Math.max(1,Math.min(n,remaining));
}
async function enqueue(port,ids,s,notify){
 if(!ids.length)throw Error('No tracks');
 // Randomize the whole list before choosing the first song, even from cache.
 ids=s.playlistShuffle==='on'?shuffled(ids):[...ids];
 const read=async()=>queueItems(await api(port,'queue'));
 const append=s.queueMode==='end';let items=await read();
 const originalLength=items.length,selected=activeIndex(items);
 let added=0;
 // Confirm new occurrences, not a fixed index. Pear can rebase its queue
 // when a track starts, and its move endpoint is not needed here.
 async function observe(check,ms=30000){
  const end=Date.now()+ms;let lastError;
  do{try{const result=await check();if(result)return result;}catch(e){lastError=e;}await sleep(100);}while(Date.now()<end);
  if(lastError)console.warn('Pear queue observation:',lastError.message);return null;
 }
 async function insert(id,position){
  const before=items;const count=countVideo(before,id);
  await api(port,'queue','POST',{videoId:id,insertPosition:position});
  const updated=await observe(async()=>{const q=await read();return countVideo(q,id)>count?q:null;});
  if(!updated)throw Error(`Queue not confirmed (${added}/${ids.length} added); track ${id}; inspect Pear queue before retrying`);
  items=updated;added++;return before;
 }
 function insertedIndex(before,after,id,preferred){
  // Identify the new occurrence when possible, including duplicate IDs.
  const old=before.map(x=>queueRenderer(x)?.videoId),now=after.map(x=>queueRenderer(x)?.videoId);
  if(now.length===old.length+1){const candidates=[];for(let i=0;i<now.length;i++)if(now[i]===id&&old.every((v,j)=>v===now[j+(j>=i?1:0)]))candidates.push(i);
   if(candidates.includes(preferred))return preferred;if(candidates.length)return candidates[0];}
  if(now[preferred]===id)return preferred;
  const candidates=now.map((v,i)=>v===id?i:-1).filter(i=>i>=0);
  return candidates.length===1?candidates[0]:-1;
 }
 const pos=(!append&&selected>=0)?'INSERT_AFTER_CURRENT_VIDEO':'INSERT_AT_END';
 notify?.(`Queuing 0/${ids.length}`);
 const before=await insert(ids[0],pos);notify?.(`Queuing 1/${ids.length}`);
 if(!append||!originalLength){
  if(originalLength){
   const preferred=selected>=0?selected+1:originalLength;
   const target=insertedIndex(before,items,ids[0],preferred);
   if(target<0)throw Error('First track queued; could not identify new entry');
   if(activeIndex(items)!==target){markTransition(port);await api(port,'queue','PATCH',{index:target});}
   const isFirst=async()=>{const q=await read();return queueId(q,activeIndex(q))===ids[0]?q:null;};
   let changed=await observe(isFirst,3500);
   if(!changed){const q=await read(),active=activeIndex(q);if(active>=0&&queueId(q,active+1)===ids[0]){markTransition(port);await api(port,'next','POST');changed=await observe(isFirst,3500);}}
   if(!changed)throw Error('First track queued; Pear did not select it');items=changed;
  }
  await api(port,'play','POST');notify?.(ids.length>1?`Playing · 1/${ids.length}`:'Play requested');
 }
 // Both modes use concurrent inserts, submitted in the desired order.
 // Pear commits each network response independently, so only speed 1
 // guarantees insertion order if the current song stays unchanged.
 const remaining=append?ids.slice(1):ids.slice(1).reverse();
 const width=queueConcurrency(s,remaining.length);
 for(let i=0;i<remaining.length;i+=width){
  const batch=remaining.slice(i,i+width);
  // Use the last confirmed snapshot rather than a redundant GET per song.
  const position=!append&&activeIndex(items)>=0?'INSERT_AFTER_CURRENT_VIDEO':'INSERT_AT_END';
  if(width===1){await insert(batch[0],position);notify?.(`${append?'Queuing':'Loading'} ${added}/${ids.length}`);continue;}
  const baseline=countVideos(items),wanted=new Map();
  for(const id of batch)wanted.set(id,(wanted.get(id)||0)+1);
  const observed=new Map();let confirmed=0;const initial=added;
  // The HTTP response is only an ACK. Poll while staggered submissions are
  // in flight, so the LCD follows actual insertions at every concurrency.
  // A slow but progressing batch is not a failure; time out only after all
  // submissions have settled AND no new occurrence has appeared for 30s.
  let settled=false,results=[],lastProgress=Date.now(),updated=null,lastError=null;
  const submitted=new Map();
  const sending=Promise.allSettled(batch.map(async(id,j)=>{
   if(j)await sleep(j*100);
   submitted.set(id,(submitted.get(id)||0)+1);
   await api(port,'queue','POST',{videoId:id,insertPosition:position});
  })).then(r=>{results=r;settled=true;lastProgress=Date.now();});
  while(true){
   try{
    const q=await read(),counts=countVideos(q);
    for(const [id,n] of wanted){const delta=Math.max(0,(counts.get(id)||0)-(baseline.get(id)||0));observed.set(id,Math.max(observed.get(id)||0,Math.min(n,submitted.get(id)||0,delta)));}
    const count=[...observed.values()].reduce((a,b)=>a+b,0);
    if(count>confirmed){confirmed=count;added=initial+count;lastProgress=Date.now();notify?.(`${append?'Queuing':'Loading'} ${added}/${ids.length}`);}
    if(confirmed===batch.length&&settled){updated=q;break;}
   }catch(e){lastError=e;}
   if(settled&&Date.now()-lastProgress>=30000)break;
   await sleep(200);
  }
  await sending;
  if(!updated){const failed=results.find(x=>x.status==='rejected');throw Error(`Queue not confirmed (${added}/${ids.length} added)${failed?': '+failed.reason.message:lastError?': '+lastError.message:''}; inspect Pear queue before retrying`);}
  items=updated;
 }

 notify?.(append?`Queued ${ids.length}`:`Loaded ${ids.length}`);
 return {count:added,total:ids.length};
}
async function enqueueTrack(port,ids,s,notify){if(!ids.length)throw Error('No tracks');const q=await api(port,'queue');const items=queueItems(q);const selected=items.findIndex(x=>queueRenderer(x)?.selected===true);const next=s.queueMode!=='end'&&selected>=0;
 if(s.playlistShuffle==='on')for(let i=ids.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
 const order=next?[...ids].reverse():ids;for(let i=0;i<order.length;i++){await api(port,'queue','POST',{videoId:order[i],insertPosition:next?'INSERT_AFTER_CURRENT_VIDEO':'INSERT_AT_END'});if(i%10===0)notify?.(`Queuing ${i+1}/${ids.length}`);if(order.length>1)await sleep(100);}
 await sleep(500);if(s.queueMode!=='end'&&items.length){const updated=queueItems(await api(port,'queue'));const target=next?selected+1:items.length;if(queueRenderer(updated[target])?.videoId===ids[0]){markTransition(port);await api(port,'queue','PATCH',{index:target});}else throw Error('Queued tracks; select first track manually');await api(port,'play','POST');}else if(!items.length)await api(port,'play','POST');
 notify?.(s.queueMode==='end'?'Queue request sent':'Play request sent');
}
async function playPlaylist(port,s,notify){
 // Resolve the entire playlist before mutating the existing queue.
 notify?.('Loading playlist…');const ids=await resolvePlaylist(s);notify?.(`Found ${ids.length} tracks`);return enqueue(port,ids,s,notify);
}
async function perform(port,action,s,notify){switch(action){case 'none':case 'like':case 'dislike':case 'forward':case 'back':return;case 'next':case 'previous':markTransition(port);seekCache.delete(port);await api(port,action,'POST');break;case 'toggle-play':case 'play':case 'pause':case 'shuffle':await api(port,action,'POST');break;case 'toggle-mute':{const v=await audio('mute',0,processOf(s));notify?.(v.isMuted?'Pear muted':'Pear unmuted',v.isMuted?0:volumeValue(v)/100);break;}case 'repeat':await api(port,'switch-repeat','POST',{iteration:1});break;case 'restart':await api(port,'seek-to','POST',{seconds:0});seekCache.delete(port);break;case 'volume-up':case 'volume-down':{const n=await writeVolume(port,s,(action==='volume-up'?1:-1)*volumeStep(s));notify?.(`Pear volume ${n}%`,n/100);break;}case 'volume-set':{const n=await writeVolume(port,s,0,number(s.volumeTarget,50,0,100));notify?.(`Pear volume ${n}%`,n/100);break;}case 'playlist':return playPlaylist(port,s,notify);case 'track':await enqueueTrack(port,[videoId(s.videoId)],s,notify);return {count:1,total:1,requested:true};default:throw Error('Unknown command');}}
async function rotate(port,ticks,s,notify){const mode=s.turnAction||'volume';const d=clamp(Math.trunc(ticks),-50,50)*(s.reverse==='on'?-1:1);if(!d||mode==='none')return;if(mode==='volume'){const n=await writeVolume(port,s,d*volumeStep(s));notify?.(`Pear volume ${n}%`,n/100);}else if(mode==='seek'){await seekBy(port,d*seekStep(s));}else if(mode==='tracks'){markTransition(port);seekCache.delete(port);for(let i=0;i<Math.min(10,Math.abs(d));i++)await api(port,d>0?'next':'previous','POST');notify?.(d>0?'Next track':'Previous track');}}
function ringColor(s){const h=String(s.ringColor||'').trim().replace(/^#/,'');return s.progress==='custom'&&/^(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(h)?'#'+h:palette[s.progress]||palette.green;}
function square(song,art,s,offline){let b='<rect width="240" height="240" fill="#101318"/>';if(art)b+=`<image href="${art}" width="240" height="240" preserveAspectRatio="xMidYMid slice"/>`;if(!song||offline)b+=`<text x="120" y="120" text-anchor="middle" fill="white" font-size="24">${offline?'Pear offline':'No track'}</text>`;else{if(song.isPaused)b+='<circle cx="120" cy="105" r="29" fill="#000" fill-opacity=".75"/><path d="M110 92v26m20-26v26" stroke="#fff" stroke-width="8" stroke-linecap="round"/>';if(s.text&&s.text!=='off'){b+='<rect y="170" width="240" height="60" fill="#000" fill-opacity=".78"/>';b+=`<text x="120" y="192" font-family="Arial" font-size="19" font-weight="bold" fill="#fff" text-anchor="middle">${xml(short(song.title,20))}</text>`;if(s.text==='both')b+=`<text x="120" y="215" font-size="17" fill="#ddd" font-family="Arial" text-anchor="middle">${xml(short(song.artist,24))}</text>`;}if(s.progress!=='off'){const p=clamp((Number(song.elapsedSeconds)||0)/(Number(song.songDuration)||1),0,1);b+=`<rect x="0" y="231" width="240" height="9" fill="#333"/><rect x="0" y="231" width="${240*p}" height="9" fill="${ringColor(s)}"/>`;}}return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">${b}</svg>`);}
function keyArt(action,s,d,error,status){let symbol=glyphs[action]||'♫',label=s.buttonLabel||names[action]||'Music',detail='',active=false;if(action==='toggle-play')symbol=!d.song||d.song.isPaused?'▶':'Ⅱ';if(volumeAction(action)){if(d.volume&&Number.isFinite(d.volume.state))detail=d.volume.isMuted?'Muted':`${Math.round(volumeValue(d.volume))}%`;else detail='No audio session';if(action==='volume-set'&&d.volume)detail=`${Math.round(number(s.volumeTarget,50,0,100))}%`;active=action==='toggle-mute'&&d.volume?.isMuted===true;}if(action==='shuffle'){active=d.shuffle?.state===true;detail=d.shuffle?.state==null?'':active?'ON':'OFF';}if(action==='repeat'){active=!!d.repeat?.mode&&d.repeat.mode!=='NONE';detail=d.repeat?.mode||'';}if(action==='playlist'||action==='track')detail=status||'PLAY / QUEUE';if(error){symbol='!';detail=short(error,22);}else if(d.offline&&!volumeAction(action)&&!((action==='playlist'||action==='track')&&status)){symbol='!';detail='Pear offline';}const bg=error||(d.offline&&!volumeAction(action)&&!((action==='playlist'||action==='track')&&status))?'#3b1820':active?'#164d38':'#172331';return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" rx="22" fill="${bg}"/><text x="120" y="108" font-family="Arial,sans-serif" font-size="69" fill="#fff" text-anchor="middle">${xml(symbol)}</text><text x="120" y="161" font-family="Arial,sans-serif" font-size="25" font-weight="bold" fill="#fff" text-anchor="middle">${xml(short(label,16))}</text><text x="120" y="200" font-family="Arial,sans-serif" font-size="20" fill="#a5e5d0" text-anchor="middle">${xml(short(detail,22))}</text></svg>`);}
function queueArt(a,s,v){
 const terminal=v.phase==='complete', failed=v.phase==='error';
 const title=failed?'Check queue':terminal?(v.requested?'Requested':'Complete'):v.total?'Loading':'Looking up';
 const detail=v.total?`${v.count||0}/${v.total}`:(failed?'See HubDeck log':'Please wait');
 const label=short(s.buttonLabel||names[a]||'Playlist',16);
 const ratio=v.total?clamp((v.count||0)/v.total,0,1):0;
 const bg=failed?'#3b1820':terminal?'#164d38':'#172331';
 const accent=failed?'#ff939a':terminal?'#71f4b3':'#a5e5d0';
 const glyph=failed?'!':terminal?'✓':'≡';
 return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" rx="22" fill="${bg}"/><text x="120" y="39" font-family="Arial" font-size="22" font-weight="bold" fill="#fff" text-anchor="middle">${xml(label)}</text><text x="120" y="104" font-family="Arial" font-size="62" fill="${accent}" text-anchor="middle">${glyph}</text><text x="120" y="145" font-family="Arial" font-size="28" font-weight="bold" fill="#fff" text-anchor="middle">${title}</text><text x="120" y="183" font-family="Arial" font-size="30" fill="${accent}" text-anchor="middle">${detail}</text><rect x="22" y="211" width="196" height="9" rx="4" fill="#52616a"/><rect x="22" y="211" width="${196*ratio}" height="9" rx="4" fill="${accent}"/></svg>`);
}
function start(){
 const {HUBDECK_PORT,HUBDECK_PLUGIN,HUBDECK_TOKEN}=process.env;if(!HUBDECK_PORT||!HUBDECK_PLUGIN||!HUBDECK_TOKEN)throw Error('Start this plugin from HubDeck.');if(typeof WebSocket!=='function')throw Error('Node.js 22 or newer required.');
 const ws=new WebSocket(`ws://127.0.0.1:${HUBDECK_PORT}`);const send=m=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(m));};let busy=false,stopped=false;const pending=new Map(),lanes=new Map(),faults=new Map(),statuses=new Map(),playlistBusy=new Set(),queueViews=new Map();
 // Multiple native bindings may share one control context (dial press and turn).
 // Store each action separately and let the artwork binding own its image.
 const key=(c,a)=>`${c}\0${a}`;const entries=c=>[...contexts.values()].filter(e=>e.context===c);const owner=c=>entries(c).filter(e=>isVisual(e.action)).sort((a,b)=>Number(isDisplay(b.action))-Number(isDisplay(a.action)))[0];
 const connection=new Map(), LOOK=Symbol('profile look');
 const blank=c=>send({event:'setTitle',context:c,title:''});
 const useProfile=e=>{if(e.last!==LOOK){send({event:'setImage',context:e.context,image:null});send({event:'setTitle',context:e.context,title:null});e.last=LOOK;}};
 const showImage=(e,img,force=false)=>{if(e.last===LOOK||e.last==null)blank(e.context);if(force||img!==e.last){send({event:'setImage',context:e.context,image:img});e.last=img;}};
 const showQueue=e=>e&&!isDisplay(e.action)&&['playlist','track'].includes(pressOf(e.action,e.settings));
 function feedback(c,caption,value){if(/(?:^|\/)dial(?:$|:)/.test(c))send({event:'showFeedback',caption,...(value===undefined?{}:{value})});}
 function report(c,err,long=false){const msg=String(err?.message||err);if(!long)faults.set(c,{message:msg,until:Date.now()+5000});send({event:'log',message:`Pear MasterHUB Integration (${c}): ${msg}`});if(!long&&connection.get(portOf(owner(c)?.settings))!==false)feedback(c,short(msg,35));}
 function paintQueue(c,force=false){
  const v=queueViews.get(c),e=owner(c);
  if(!v)return;
  if(v.until<=Date.now()){queueViews.delete(c);faults.delete(c);statuses.delete(c);if(showQueue(e))showImage(e,keyArt(pressOf(e.action,e.settings),e.settings,{},'',''),force);return;}
  if(!showQueue(e))return;
  showImage(e,queueArt(pressOf(e.action,e.settings),e.settings,v),force);
 }
 function updateQueue(c,caption){
  const v=queueViews.get(c);if(!v||v.phase!=='loading')return;
  const count=caption.match(/(\d+)\s*\/\s*(\d+)/),found=caption.match(/Found (\d+) tracks/);
  if(count){v.total=Number(count[2]);v.count=Math.max(v.count||0,Number(count[1]));}
  else if(found){v.total=Number(found[1]);}
  v.caption=caption;if(v.total&&(v.count===1||v.count===v.total||Math.floor((v.count||0)/25)>Math.floor((v.logged||0)/25))){v.logged=v.count;send({event:'log',message:`Pear MasterHUB Integration (${c}): ${v.count}/${v.total} confirmed`});}paintQueue(c);
 }
 function finishQueue(c,result,error){
  const v=queueViews.get(c)||{count:0,total:0};
  if(error){v.phase='error';v.error=String(error?.message||error);}
  else {v.phase='complete';v.requested=!!result?.requested;v.count=result?.count??v.count;v.total=result?.total??v.total;}
  const dwell=error?30000:3000;
  v.until=Date.now()+dwell;queueViews.set(c,v);statuses.delete(c);paintQueue(c,true);
  // Expire this terminal frame promptly, without clearing a newer job.
  setTimeout(()=>{if(!stopped&&queueViews.get(c)===v)paintQueue(c,true);},dwell);
  send({event:'log',message:`Pear MasterHUB Integration (${c}): ${error?'Queue failed':v.requested?'Track requested':'Queue complete'} ${v.count}/${v.total}${error?' - '+v.error:''}`});
 }
 function run(c,a,s,fn,lane='transport'){
  const p=portOf(s),k=lane==='volume'?'windows-audio':`${p}:${lane}`;
  const old=lanes.get(k)||Promise.resolve();const next=old.catch(()=>{}).then(async()=>{
   if(stopped)return;const job=lane==='playlist';
   if(job){faults.delete(c);statuses.delete(c);queueViews.set(c,{phase:'loading',count:0,total:0,until:Infinity});paintQueue(c,true);}
   try{
    const result=await fn(p,(caption,value)=>{if(job)updateQueue(c,caption);else{feedback(c,caption,value);statuses.set(c,{message:caption,until:Date.now()+5000});}void tick();});
    faults.delete(c);if(job)finishQueue(c,result);
   }catch(e){if(job)finishQueue(c,null,e);report(c,e,job);}
   finally{void tick();}
  });lanes.set(k,next);void next.finally(()=>{if(lanes.get(k)===next)lanes.delete(k);});
 }

 function turn(c,a,s,ticks){if(!Number.isFinite(ticks)||!ticks)return;const k=key(c,a);let t=pending.get(k);if(t){t.ticks=clamp(t.ticks+ticks,-50,50);t.settings=s;return;}t={ticks:clamp(ticks,-50,50),settings:s};pending.set(k,t);setTimeout(()=>{pending.delete(k);const mode=t.settings.turnAction||'volume';run(c,a,t.settings,(p,n)=>rotate(p,t.ticks,t.settings,n),mode==='volume'?'volume':'transport');},90);}
 async function tick(){if(busy||stopped||!contexts.size)return;busy=true;try{const list=[...contexts.values()].filter(e=>owner(e.context)===e);const groups=new Map();for(const e of list){const p=portOf(e.settings);if(!groups.has(p))groups.set(p,[]);groups.get(p).push(e);}
 await Promise.all([...groups].map(async([p,es])=>{const d={song:null,art:null,offline:false};try{d.song=smoothSong(p,predictedSong(p,await getSong(p)));}catch{d.offline=true;playbackStates.delete(p);seekCache.delete(p);}connection.set(p,!d.offline);if(!d.offline){const actions=es.map(e=>pressOf(e.action,e.settings));const asks=[];const read=(prop,path)=>asks.push(api(p,path).then(v=>d[prop]=v).catch(()=>{}));if(es.some(e=>isDisplay(e.action)))asks.push(getArt(d.song?.imageSrc).then(v=>d.art=v));if(actions.includes('shuffle'))read('shuffle','shuffle');if(actions.includes('repeat'))read('repeat','repeat-mode');await Promise.all(asks);}
 const volumeReads=new Map();for(const e of es){if(!isDisplay(e.action)&&volumeAction(pressOf(e.action,e.settings))){const n=processOf(e.settings);if(!volumeReads.has(n))volumeReads.set(n,audio('get',0,n).catch(()=>null));}}
 for(const e of es){if(contexts.get(key(e.context,e.action))!==e||owner(e.context)!==e)continue;if(e.action==='now-playing'&&(d.offline||!d.song)){useProfile(e);continue;}const f=faults.get(e.context);const error=f&&f.until>Date.now()?f.message:'';const a=pressOf(e.action,e.settings);const view=!isDisplay(e.action)&&volumeAction(a)?{...d,offline:false,volume:await volumeReads.get(processOf(e.settings))}:{...d,offline:false};if(contexts.get(key(e.context,e.action))!==e||owner(e.context)!==e)continue;if(showQueue(e)&&queueViews.has(e.context)){paintQueue(e.context);continue;}const img=e.action==='now-playing'?render(d.song,d.art,e.settings):e.action==='square-now-playing'?square(d.song,d.art,e.settings):keyArt(a,e.settings,view,error,statuses.get(e.context)?.until>Date.now()?statuses.get(e.context).message:'');showImage(e,img);}}));
 }catch(e){send({event:'log',message:`Pear refresh: ${e.message}`});}finally{busy=false;}}
 ws.addEventListener('open',()=>send({event:'register',plugin:HUBDECK_PLUGIN,token:HUBDECK_TOKEN}));
 ws.addEventListener('message',e=>{let m;try{m=JSON.parse(e.data);}catch{return;}const c=m.context;if(!c)return;const a=aid(m.action)||owner(c)?.action||entries(c)[0]?.action||'now-playing';const k=key(c,a);const old=contexts.get(k);const s={...(old?.settings||{}),...(m.settings||{})};
 if(m.event==='willAppear'||m.event==='didReceiveSettings'){contexts.set(k,{context:c,action:a,settings:s,last:null});if(isVisual(a)&&owner(c)?.action===a){if(a==='now-playing'&&connection.get(portOf(s))===false)useProfile(owner(c));else paintQueue(c,true);}void tick();return;}
 if(m.event==='willDisappear'){if(m.action)contexts.delete(k);else for(const x of entries(c))contexts.delete(key(c,x.action));const o=owner(c);if(o){o.last=null;void tick();}return;}
 if(m.event==='keyDown'&&a!=='rotation'&&a!=='volume-fader'){const act=pressOf(a,s);if(act==='none')return;const p=portOf(s);if(act==='playlist'||act==='track'){if(playlistBusy.has(p)){send({event:'log',message:`Pear MasterHUB Integration (${c}): Already queuing`});return;}playlistBusy.add(p);run(c,a,s,async(p,n)=>{try{return await perform(p,act,s,n);}finally{playlistBusy.delete(p);}},'playlist');}else run(c,a,s,(p,n)=>perform(p,act,s,n),act.startsWith('volume-')||act==='toggle-mute'?'volume':'transport');}
 if(m.event==='dialRotate'&&(a==='rotation'||a==='now-playing'))turn(c,a,s,Number(m.ticks));
 if(m.event==='slide'&&a==='volume-fader'&&Number.isFinite(Number(m.value))){const v=clamp(Math.round(Number(m.value)),0,100);const q=key(c,a);const prev=pending.get(q);if(prev){prev.value=v;prev.settings=s;}else{const t={value:v,settings:s};pending.set(q,t);setTimeout(()=>{pending.delete(q);run(c,a,t.settings,(p,n)=>perform(p,'volume-set',{...t.settings,volumeTarget:t.value},n),'volume');},100);}}
 });
 const timer=setInterval(tick,1000);const queueTimer=setInterval(()=>{for(const [c,v] of queueViews){if(v.until<=Date.now()&&!owner(c)){queueViews.delete(c);faults.delete(c);statuses.delete(c);}else paintQueue(c,true);}},1500);const stop=()=>{stopped=true;clearInterval(timer);clearInterval(queueTimer);stopAudio();};ws.addEventListener('close',stop);ws.addEventListener('error',stop);
}
module.exports={render,square,keyArt,perform,rotate,enqueue,resolvePlaylist,scanPlaylist,assignedJson,videoId,playlistId,volumeValue,writeVolume,predictedSong,playPlaylist,smoothSong,markTransition,queueConcurrency,queueArt};if(require.main===module)start();
