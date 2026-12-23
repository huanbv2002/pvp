import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Core} from '../web/core.js';
export const root=fileURLToPath(new URL('../../export-br2-eu/',import.meta.url));
export async function fixture(testRawCity=false,chars=["YUG","ALI"],stage="ST0"){
 const core=await Core.create(readFileSync(new URL('../web/core.wasm',import.meta.url)));
 core.testRawCity=testRawCity;
 function load(p){core.file(p,readFileSync(join(root,p)));}
 function walk(p){for(const e of readdirSync(join(root,p),{withFileTypes:true})){
  const q=p+'/'+e.name;e.isDirectory()?walk(q):load(q);
 }}
 walk('engine');load('manifest.json');
 for(const c of new Set(chars))for(const f of ['human','beast'])load('characters/'+c+'_1P_'+f+'.glb');
 for(const f of readdirSync(join(root,'stages')))if(f.startsWith(stage))load('stages/'+f);
 return core;
}
