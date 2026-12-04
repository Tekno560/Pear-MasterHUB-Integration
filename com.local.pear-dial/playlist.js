'use strict';
// Public metadata only. No cookies, credentials, or audio/video downloads.
const valid=v=>typeof v==='string'&&/^[\w-]{11}$/.test(v);
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
function shuffled(ids,random=Math.random){const a=[...ids];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function assignedJson(html,marker){let offset=0;for(;;){const i=html.indexOf(marker,offset);if(i<0)return null;offset=i+marker.length;const tail=html.slice(offset);const start=offset+(tail.match(/^\s*(?:=\s*)?\{/ )?.[0].lastIndexOf('{')??-1);if(start<offset)continue;let depth=0,str=false,esc=false;for(let j=start;j<html.length;j++){const c=html[j];if(str){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')str=false;}else if(c==='"')str=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){try{return JSON.parse(html.slice(start,j+1));}catch{break;}}}}}
function scanPlaylist(data){const ids=[],tokens=[];function walk(n){if(!n||typeof n!=='object')return;
 if(n.musicResponsiveListItemRenderer){const r=n.musicResponsiveListItemRenderer;const v=r.playlistItemData?.videoId||r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;if(valid(v))ids.push(v);return;}
 if(n.playlistVideoRenderer||n.playlistPanelVideoRenderer){const r=n.playlistVideoRenderer||n.playlistPanelVideoRenderer;if(r.isPlayable!==false&&valid(r.videoId))ids.push(r.videoId);return;}
 if(n.nextContinuationData?.continuation||n.reloadContinuationData?.continuation){tokens.push(n.nextContinuationData?.continuation||n.reloadContinuationData.continuation);return;}
 if(n.continuationItemRenderer){const t=n.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token||n.continuationItemRenderer.button?.buttonRenderer?.command?.continuationCommand?.token;if(t)tokens.push(t);return;}
 for(const v of Object.values(n))walk(v);
 }walk(data);return {ids,tokens:[...new Set(tokens)]};}
function listRoot(n){if(!n||typeof n!=='object')return null;if(n.playlistVideoListRenderer)return n.playlistVideoListRenderer;if(n.musicPlaylistShelfRenderer)return n.musicPlaylistShelfRenderer;for(const v of Object.values(n)){const f=listRoot(v);if(f)return f;}return null;}
function configString(html,key){const v=html.match(new RegExp('"'+key+'"\\s*:\\s*"([^"\\\\]+)"'))?.[1];return v||null;}
function checked(ids){if(!ids.length)throw Error('No playable tracks found');return ids;}
function cleanError(e){const last=String(e?.message||e).trim().split(/\r?\n/).filter(Boolean).slice(-1)[0]||'Unknown failure';return last.slice(0,300);}
async function publicPlaylist(id,host){
 const headers={'User-Agent':UA,'Accept-Language':'en-US,en;q=0.9','Accept':'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8'};
 const r=await fetch(`https://${host}/playlist?list=${encodeURIComponent(id)}&hl=en`,{signal:AbortSignal.timeout(12000),headers});if(!r.ok)throw Error(`HTTP ${r.status}`);const html=await r.text();
 const data=assignedJson(html,'var ytInitialData =')||assignedJson(html,'window["ytInitialData"] =')||assignedJson(html,'window[\'ytInitialData\'] =')||assignedJson(html,'ytInitialData =')||assignedJson(html,'"ytInitialData":');
 const key=configString(html,'INNERTUBE_API_KEY'),version=configString(html,'INNERTUBE_CLIENT_VERSION');
 const client={clientName:host==='music.youtube.com'?'WEB_REMIX':'WEB',clientVersion:version,hl:'en',gl:'US'};
 async function browse(body){if(!key||!version)throw Error('Missing playlist browse configuration');const res=await fetch(`https://${host}/youtubei/v1/browse?key=${encodeURIComponent(key)}`,{method:'POST',headers:{...headers,'Content-Type':'application/json','Origin':`https://${host}`},body:JSON.stringify({context:{client},...body}),signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error(`Browse HTTP ${res.status}`);return res.json();}
 let root=listRoot(data);if(!root&&key&&version)root=listRoot(await browse({browseId:'VL'+id}));if(!root)throw Error('Playlist list missing (blocked, private, or page changed)');
 let {ids,tokens}=scanPlaylist(root);const seen=new Set();while(tokens.length){const token=tokens[0];if(seen.has(token))throw Error('Playlist pagination repeated or incomplete');seen.add(token);const page=scanPlaylist(await browse({continuation:token}));if(!page.ids.length&&page.tokens.length)throw Error('Playlist continuation missing tracks');ids.push(...page.ids);tokens=page.tokens;}
 return checked(ids);
}
async function resolvePlaylist(s,{videoId,playlistId}){
 const manual=String(s.trackIds||'').trim();if(manual)return checked(manual.split(/[\s,]+/).filter(Boolean).map(videoId));
 const id=playlistId(s.playlistId);const errors=[];
 for(const host of ['www.youtube.com','music.youtube.com']){try{return await publicPlaylist(id,host);}catch(e){errors.push(`${host}: ${cleanError(e)}`);}}
 throw Error(`Playlist lookup failed: ${errors.join('; ')}. Check the playlist URL or paste manual track IDs.`);
}
module.exports={resolvePlaylist,scanPlaylist,assignedJson,shuffled,publicPlaylist};
