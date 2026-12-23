// Shared harness for the UI tests: loads dist/app.js and every view script that dist/index.html lists, in order,
// into one vm context with the same DOM stubs as scripts/test-ui.mjs. Each view's tests live in its own file.
import {readFileSync} from 'node:fs';import vm from 'node:vm';
export const viewScripts=()=>[...readFileSync('dist/index.html','utf8').matchAll(/<script src="\.\/(views\/[^"]+\.js)"/g)].map(m=>'dist/'+m[1]);
export function loadApp(){
 const content=readFileSync('dist/app.js','utf8').replace(/init\(\)\.catch\(e=>\{.*$/s,'');
 const root={innerHTML:''},overlay={innerHTML:''},klass={add(){},remove(){}},toasts=[];
 const document={activeElement:null,querySelector(s){return s==='#app'?root:s==='#overlay'?overlay:s==='.app'?{classList:klass}:null},querySelectorAll(){return[]},addEventListener(){},getElementById(){return null},createElement(){return {remove(){},set innerHTML(v){toasts.push(v)}}},body:{append(){}}};
 const store={};const ctx=vm.createContext({document,window:{addEventListener(){}},location:{hash:'',origin:'https://example.com',search:''},localStorage:{getItem(k){return k in store?store[k]:null},setItem(k,v){store[k]=String(v)},removeItem(k){delete store[k]}},URL,URLSearchParams,structuredClone,requestAnimationFrame(){},setTimeout(){},console});
 vm.runInContext(content,ctx);for(const f of viewScripts())vm.runInContext(readFileSync(f,'utf8'),ctx,{filename:f});
 const evalCode=s=>vm.runInContext(s,ctx);
 const seed=JSON.parse(readFileSync('dist/system.json','utf8'));ctx.seed=seed;evalCode('model=structuredClone(seed); defaultModel=structuredClone(seed); rebuildStores()');
 const snap=k=>JSON.parse(readFileSync('dist/analytics/'+k+'.json','utf8'));
 const snaps={house:snap('house'),envelope:snap('envelope'),solar:snap('solar'),rooms:snap('rooms.simulation')};ctx.houseSnaps=snaps;
 // Simulation mode with the house snapshot already loaded, as the page has it once loadHouse() resolves.
 const simulate=()=>evalCode(`mode='demo';live={backend:"hosted-sqlite",collector:{connected:false,polls:0,samples:0},sources:[],values:{}};localAvailable=true;houseData={...houseSnaps};houseFor=mode;housePhase=houseSnaps.house.data.installed||'current';houseChoice={...houseSnaps.envelope.data.base};selected=null`);
 return {ctx,root,overlay,toasts,evalCode,seed,snaps,simulate};
}
