import {readFileSync,readdirSync} from "node:fs";
import {join,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {Core} from "../web/core.js";
const root=fileURLToPath(new URL("../../export-br2-eu/",import.meta.url));
const wasm=process.argv[2]||fileURLToPath(new URL("../web/core.wasm",import.meta.url));
const core=await Core.create(readFileSync(wasm));
function load(path){core.file(path,readFileSync(join(root,path)));}
function walk(dir){for(const ent of readdirSync(join(root,dir),{withFileTypes:true})){
  const p=dir+"/"+ent.name;if(ent.isDirectory())walk(p);else load(p);
}}
walk("engine");load("manifest.json");
for(const c of ["YUG","ALI"])for(const f of ["human","beast"])load("characters/"+c+"_1P_"+f+".glb");
for(const f of readdirSync(join(root,"stages")))if(f.startsWith("ST0"))load("stages/"+f);
let s=core.init("YUG","ALI","ST0",true);
console.log("INIT",s.frame,s.fighters.map(f=>[f.code,f.joints.length]),s.banks);
let frames=0;
for(let k=0;k<420;k++){
 const pad=k>180&&k<240?0x2000:k===250?0x1000:k%30===0?0x80:k%37===0?0x40:0;
 s=core.step(pad,0);frames++;
 if(!s.fighters.every(f=>f.joints.length>0&&Number.isFinite(f.hp)))throw Error("invalid state");
}
console.log("PASS",frames,"frames",s.frame,s.roundState,s.fighters.map(f=>[f.action,f.hp,f.form]));
core.cpu(false);s=core.reset();console.log("RESET",s.frame,s.roundState);
