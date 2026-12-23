import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Core} from '../web/core.js';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../export-br2-eu/',import.meta.url));
const core=await Core.create(readFileSync(new URL('../web/core.wasm',import.meta.url)));
function load(p){core.file(p,readFileSync(join(root,p)));}
function walk(p){for(const e of readdirSync(join(root,p),{withFileTypes:true})){
 const q=p+'/'+e.name;e.isDirectory()?walk(q):load(q);
}}
walk('engine');load('manifest.json');
for(const c of ['YUG','ALI'])for(const f of ['human','beast'])load('characters/'+c+'_1P_'+f+'.glb');
for(const f of readdirSync(join(root,'stages')))if(f.startsWith('ST0'))load('stages/'+f);
core.init('YUG','ALI','ST0',false);
const seen={air:false,land:false,damage:false,beast:false,sound:false,combo:false,effect:false};
for(let i=0;i<700;i++){
 let p1=0,p2=0;
 if(i>180&&i<235){p1=0x2000;p2=0x8000;}
 if(i===250)p1=0x1000;
 if(i>320&&i<550&&i%16===0)p1=0x80;
 if(i>320&&i<550)p2=0x2000;
 if(i>550&&i<650)p1=0x20;
 const s=core.step(p1,p2),[a,b]=s.fighters;
 seen.air ||= !a.grounded;
 seen.land ||= seen.air&&a.grounded;
 seen.damage ||= b.hp<200;
 seen.beast ||= a.form===1;
 seen.sound ||= s.sounds.length>0;
 seen.effect ||= s.effects.length>0;
 for(const q of s.effects)assert.ok(q.pos.length===4&&q.uv.length===4);
 seen.combo ||= a.combo>0;
 assert.ok(a.joints.length&&b.joints.length);
}
for(const [key,value] of Object.entries(seen))assert.ok(value,'Missing observed '+key);
console.log('PASS',seen);
