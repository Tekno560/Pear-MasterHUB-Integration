const assert=require('node:assert/strict');
const p=require('../com.local.pear-dial/plugin.js');
const res=data=>new Response(data===undefined?null:JSON.stringify(data),{status:data===undefined?204:200});
const realSetTimeout=global.setTimeout;global.setTimeout=(f,ms,...a)=>realSetTimeout(f,Math.max(1,ms/50),...a);
for(const mode of ['on','off']){for(const width of [1,2,4,8,10,12])assert.equal(p.queueConcurrency({playlistShuffle:mode,queueConcurrency:String(width)},140),width);assert.equal(p.queueConcurrency({playlistShuffle:mode,queueConcurrency:500},140),12);assert.equal(p.queueConcurrency({playlistShuffle:mode,queueConcurrency:16},3),3);}
const manifest=require('../com.local.pear-dial/manifest.json');
assert.equal(manifest.version,'1.0.0');
assert.equal(manifest.name,'Pear MasterHUB Integration');
for(const action of manifest.actions)for(const p of action.params||[])if(p.key==='queueConcurrency')assert.deepEqual(p.options.map(x=>+x[0]),[1,2,4,8,10,12]);
const ids=Array.from({length:140},(_,i)=>'v'+String(i).padStart(10,'0'));
(async()=>{
 for(const mode of ['on','off'])for(const width of [1,2,4,8,10,12]){
  let q=['old00000001'],idx=0,posts=0,playAt=0,progress=[],duringSubmission=false;
  global.fetch=async(url,opts={})=>{const path=new URL(url).pathname.split('/').pop(),method=opts.method||'GET',b=opts.body?JSON.parse(opts.body):{};if(path==='queue'&&method==='GET')return res({items:q.map((videoId,i)=>({playlistPanelVideoRenderer:{videoId,selected:i===idx}}))});if(path==='queue'&&method==='POST'){posts++;setTimeout(()=>q.splice(idx+1,0,b.videoId),120);return res();}if(path==='queue'&&method==='PATCH'){idx=b.index;return res();}if(path==='play'){playAt=posts;return res();}throw Error('unexpected '+method+' '+path);};
  const result=await p.enqueue(26538,ids,{playlistShuffle:mode,queueMode:'next',queueConcurrency:String(width)},s=>{const m=s.match(/Loading (\d+)\/140/);if(m){const count=+m[1];progress.push(count);if(count>1&&posts<140)duringSubmission=true;}});
  assert.equal(q.length,141);assert.deepEqual(q.slice(1).sort(),ids.slice().sort());assert.equal(posts,140);assert.equal(playAt,1);assert.deepEqual(result,{count:140,total:140});assert.equal(progress.at(-1),140);assert(progress.every((x,i)=>i===0||x>progress[i-1]));assert(duringSubmission);console.log('PASS mode',mode,'concurrency',width,'confirmed progress events',progress.length);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
