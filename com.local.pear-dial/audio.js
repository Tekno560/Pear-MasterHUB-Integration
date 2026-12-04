'use strict';
// Persistent Windows PowerShell worker, started lazily. No external packages.
const {spawn}=require('node:child_process');
const path=require('node:path');
const readline=require('node:readline');
const fs=require('node:fs');
let current=null, seq=0;
function stopAudio(){const w=current;if(w){current=null;w.fail(Error('Windows audio worker stopped'));w.child.kill();}}
function worker(){
 if(current)return current;
 if(process.platform!=='win32')throw Error('Windows app volume requires Windows');
 const program=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 // Inline command avoids changing PowerShell execution policy; source is in the ZIP.
 const script=fs.readFileSync(path.join(__dirname,'audio-session.ps1'),'utf8');
 const child=spawn(program,['-NoLogo','-NoProfile','-NonInteractive','-MTA','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,stdio:['pipe','pipe','pipe']});
 let readyResolve,readyReject;
 const w={child,pending:new Map(),ready:new Promise((res,rej)=>{readyResolve=res;readyReject=rej;}),fail:null};
 current=w; let stderr='';
 const startup=setTimeout(()=>{w.fail(Error('Windows audio worker startup timed out'));child.kill();},15000);
 w.fail=e=>{clearTimeout(startup);if(current===w)current=null;readyReject(e);for(const p of w.pending.values()){clearTimeout(p.timer);p.reject(e);}w.pending.clear();};
 child.stderr.on('data',b=>{stderr=(stderr+b.toString()).slice(-600);});
 child.on('error',w.fail);child.stdin.on('error',w.fail);
 child.on('exit',(code)=>w.fail(Error(`Windows audio worker exited (${code})${stderr?': '+stderr.trim():''}`)));
 readline.createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{let m;try{m=JSON.parse(line);}catch{return;}if(Object.hasOwn(m,'ready')){clearTimeout(startup);if(m.ready)readyResolve();else{w.fail(Error(m.error||'Windows audio initialization failed'));child.kill();}return;}const p=w.pending.get(m.id);if(!p)return;w.pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(m.error));else p.resolve(m.result);});
 return w;
}
async function audio(op,value=0,processName=''){
 const w=worker();await w.ready;if(current!==w)throw Error('Windows audio worker stopped');
 const id=++seq;
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{w.fail(Error('Windows audio session timed out'));w.child.kill();},5000);w.pending.set(id,{resolve,reject,timer});w.child.stdin.write(JSON.stringify({id,op,value,processName})+'\n',err=>{if(err){w.fail(err);w.child.kill();}});});
}
module.exports={audio,stopAudio};
