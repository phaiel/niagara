// Shared config contract. All operations affect registry records only, never physical equipment.
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fieldAliases={from_port_id:'from_port',to_port_id:'to_port',state_signal_id:'state_signal',counter_signal_id:'counter_signal',context_signal_id:'context_signal',metadata:'meta'};
const seedModel=JSON.parse(ASSETS['/system.json'].body);
async function readConfiguration(env){const r=await read(env,'SELECT revision,document FROM model_configuration WHERE id=1');return r?{model:JSON.parse(r.document),revision:r.revision}:{model:structuredClone(seedModel),revision:0}}
function invalid(message){fail('invalid_body',message,'Use the documented request schema and existing resource IDs.',422)}
function checkSafe(v){if(Array.isArray(v))v.forEach(checkSafe);else if(isObject(v))for(const [k,x] of Object.entries(v)){if(PRIVATE_KEYS.test(k)||['__proto__','constructor','prototype'].includes(k))invalid('Secret or reserved field: '+k);checkSafe(x)}}
function checkField(value,spec,m,key){
 if(value===null&&spec.nullable)return;
 const ok=spec.type==='string'?typeof value==='string'&&value.length>=(spec.minLength||0)&&value.length<=512:spec.type==='boolean'?typeof value==='boolean':spec.type==='integer'?Number.isInteger(value)&&value>=spec.minimum&&value<=spec.maximum:spec.type==='object'?isObject(value):spec.type==='array'?Array.isArray(value)&&value.length>=(spec.minItems||0)&&value.length<=(spec.maxItems||100):false;
 if(!ok||spec.enum&&!spec.enum.includes(value))invalid('Invalid '+key);
 if(spec['x-reference']&&!m[spec['x-reference']].some(r=>r.id===value))invalid('Unknown '+key+': '+value);
 if(spec.items)value.forEach(v=>checkField(v,spec.items,m,key));
 if(spec.additionalProperties&&isObject(value))Object.values(value).forEach(v=>checkField(v,spec.additionalProperties,m,key));
 checkSafe(value);
}
function mutationCandidate(m,type,rid,body,method){
 const def=CONTRACT.mutations[type];if(!def)fail('method_not_allowed','Resource is read-only.','Only configuration resources accept POST or PATCH.',405);
 if(!isObject(body))invalid('Request must be a JSON object.');
 checkSafe(body);
 const existing=rid?m[type].find(x=>x.id===rid):null;
 if(method==='PATCH'&&!existing)fail('not_found','Resource not found.','Retrieve the resource first.',404);
 const id=rid||body.id||(type==='connections'&&body.from_port_id&&body.to_port_id?body.from_port_id+'>'+body.to_port_id:null);
 if(typeof id!=='string'||!/^[A-Za-z0-9_.:>\-]{1,180}$/.test(id))invalid('A stable ID is required (letters, digits, dot, underscore, colon, hyphen or >).');
 if(method==='POST'&&m[type].some(x=>x.id===id))fail('resource_exists','A resource with this ID already exists.','GET or PATCH the existing resource.',409);
 const values=Object.fromEntries(Object.keys(def.fields).map(k=>[k,existing?.[fieldAliases[k]||k]]).filter(([,v])=>v!==undefined));
 for(const [k,v] of Object.entries(body)){
  if(k==='id'&&method==='POST')continue;
  if(!Object.hasOwn(def.fields,k))invalid('Unknown or read-only field: '+k);
  if(existing&&def.immutable.includes(k)&&JSON.stringify(v)!==JSON.stringify(values[k]))invalid('Immutable field: '+k+'; create a new resource to preserve history.');
  values[k]=v;
 }
 const data={...structuredClone(def.defaults),...values};
 for(const k of def.required)if(data[k]==null)invalid('Missing '+k);
 for(const [k,v] of Object.entries(data))checkField(v,def.fields[k],m,k);
 if(type==='connections'){
  const from=m.ports.find(p=>p.id===data.from_port_id),to=m.ports.find(p=>p.id===data.to_port_id),medium={supply:'water',return:'water',control:'control',measurement:'telemetry'}[data.kind];
  if(!from||!to||from.id===to.id||from.asset_id===to.asset_id||from.medium!==medium||to.medium!==medium||from.direction==='in'||to.direction==='out')fail('incompatible_ports','Connection endpoints are incompatible.','Use compatible output and input ports on two different assets.',422);
  if(m.connections.some(c=>c.id!==id&&c.from_port===from.id&&c.to_port===to.id&&c.kind===data.kind))fail('resource_exists','Connection already exists.','Use the existing connection ID.',409);
 }
 if(type==='zones'&&data.metadata.emitter_id&&!m.assets.some(a=>a.id===data.metadata.emitter_id))invalid('Unknown emitter_id.');
 if(type==='signals'){
  if(Object.keys(data.binding).some(k=>!Object.hasOwn(safeBinding(data.binding),k)))invalid('Unsupported signal binding field.');
  if(data.source_id==='viessmann'&&(typeof data.metadata.feature!=='string'||!/^[^|]+\|[^|]+$/.test(data.metadata.feature)))invalid('Viessmann signals require metadata.feature in feature|property format.');
  if(data.source_id==='mqtt'&&data.binding.topic!==undefined&&(typeof data.binding.topic!=='string'||/[+#]/.test(data.binding.topic)))invalid('MQTT topic must be exact.');
  if(data.binding.scale!==undefined&&!Number.isFinite(data.binding.scale)||data.binding.offset!==undefined&&!Number.isFinite(data.binding.offset))invalid('Binding scale and offset must be finite numbers.');
 }
 if(type==='calculations'){
  const output=m.signals.find(s=>s.id===id),length={difference:2,water_heat:3}[data.operation];
  if(!output||output.source_id!=='derived'||output.data_type!=='number'||data.inputs.some(x=>m.signals.find(s=>s.id===x)?.data_type!=='number')||(length&&data.inputs.length!==length)||new Set(data.inputs).size!==data.inputs.length)invalid('Calculation requires a numeric derived output signal and valid numeric inputs.');
  const graph=new Map(m.calculations.filter(c=>c.id!==id).map(c=>[c.id,c.inputs]));graph.set(id,data.inputs);
  const visit=(x,seen)=>{if(seen.has(x))invalid('Calculation dependency cycle.');for(const y of graph.get(x)||[])visit(y,new Set([...seen,x]))};visit(id,new Set());
 }
 if(type==='interval_profiles'){const lookup=x=>m.signals.find(s=>s.id===x)?.data_type;if(lookup(data.state_signal_id)!=='boolean'||data.counter_signal_id&&lookup(data.counter_signal_id)!=='number'||data.context_signal_id&&lookup(data.context_signal_id)!=='number')invalid('Interval state must be boolean; counter/context must be numeric.')}
 return {...existing,id,...Object.fromEntries(Object.entries(data).map(([k,v])=>[fieldAliases[k]||k,v]))}
}
async function mutateConfig(req,env,url,type,rid,config){
 const p=url.searchParams;for(const [k] of p)if(k!=='simulate')fail('invalid_parameter','Unknown mutation parameter.','Use simulate=true or false.');
 if(p.has('simulate')&&!['true','false'].includes(p.get('simulate')))fail('invalid_parameter','Invalid simulate value.','Use true or false.');
 if(req.headers.get('Origin')&&req.headers.get('Origin')!==url.origin)fail('origin_rejected','Cross-origin request rejected.','Use same-origin or authorized service access.',403);
 const size=Number(req.headers.get('Content-Length')||0);if(size>32768)fail('body_too_large','Body exceeds 32 KiB.','Submit one resource.',413);
 const raw=await req.text();if(encoder.encode(raw).length>32768)fail('body_too_large','Body exceeds 32 KiB.','Submit one resource.',413);
 let body;try{body=JSON.parse(raw)}catch{fail('invalid_json','Malformed JSON.','Send an application/json request body.')}
 const m=config.model,record=mutationCandidate(m,type,rid,body,req.method);
 if(p.get('simulate')==='true'){const candidate=canonical(type,record);return apiResponse({id:'simulation_'+utf64(type+':'+record.id),object:'configuration_simulation',live_mode:false,created_at:null,updated_at:null,metadata:{},simulated:true,valid:true,resource:candidate,...(type==='connections'?{connection:candidate}:{}),explanation:'Valid configuration. No model or physical equipment was changed.'})}
 const existing=m[type].find(x=>x.id===record.id),at=new Date().toISOString();
 if(existing&&JSON.stringify(existing)===JSON.stringify(record))return apiResponse(expand(type,canonical(type,existing),new URLSearchParams(),m));
 record.created_at=existing?.created_at??(existing?null:at);record.updated_at=at;
 const next=structuredClone(m);next[type]=next[type].filter(x=>x.id!==record.id);next[type].push(record);
 const result=config.revision===0?await write(env,'INSERT OR IGNORE INTO model_configuration(id,revision,document) VALUES(1,1,?)',JSON.stringify(next)):await write(env,'UPDATE model_configuration SET revision=revision+1,document=? WHERE id=1 AND revision=?',JSON.stringify(next),config.revision);
 if(!result.meta?.changes)fail('write_conflict','Configuration changed concurrently.','Re-read and retry the scoped mutation.',409);
 return apiResponse(expand(type,canonical(type,record),new URLSearchParams(),next),req.method==='POST'?201:200);
}
