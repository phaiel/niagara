'use strict';
// Plan: design-day mode. Spec: docs/design-reasoning.md, "Plan mode: the components".
// Which rooms fall short on the design day, today or after the renovation, and what water temperature the house needs.
// The physics is the House page's design check (roomCheck, radiatorOutput, radiantFlux, roomLoad, circuitNeeds); this
// view adds the temperature each room holds, the water temperature strip, the schedule and the layout. Its tunables are
// [design.view] in analytics/config/rooms_plan.toml, read through lib().design.view.
const PLAN_SCENARIOS=[['today','Today’s house'],['renovation','After renovation']];
const PLAN_TABS=[['plan','Plan'],['schedule','Radiator schedule'],['envelope','Envelope']];
const PLAN_CIRCUITS=['radiators','radiant'];
const PLAN_STATES={holds:'Holds',short:'Short',none:'No heat',unrated:'No size'};
const PLAN_UI={gapPx:6,clickAfterDragMs:250};   // px between strip labels and beside the hover card; a click this soon after a drag is part of it
let planScenario='today',planTab='plan',planStep={},planPanelScroll=0,planDragEnd=0,planFocusLine=null,planLast=null;

const planPhase=(s=planScenario)=>s==='renovation'?'renovated':installedPhase();
const planView=()=>lib().design.view;
const planRange=()=>lib().design.supply_range_f;
const planBtu=v=>v==null?'–':fmt(Math.round(v/10)*10,0);
const planNeedText=n=>n==null?'–':n===Infinity?'> '+fmt(planRange()[1],0)+'°':n+'°';
const planX=v=>Math.max(0,Math.min(100,(v-planRange()[0])/(planRange()[1]-planRange()[0])*100));

// ---- the numbers ----
// Output of a room's emitters, Btu/h, at the chosen supply (the check's mean water) with the room at roomF.
function planEmit(c,roomF){if(c.radiant)return radiantFlux(c.radiant.p,c.mean,roomF)*c.area*c.radiant.p.coverage;
 return c.rads.reduce((a,x)=>a+(radiatorOutput(x.unit.rating,c.mean,roomF)||0),0)}
// The temperature a room holds at the design outdoor temperature: where its emitters' output meets its loss,
// UA × (T − outdoor), by bisection; the indoor design temperature itself when the emitters cover the loss there.
function planHeld(c){if(!['ok','tight','short'].includes(c.status))return null;const d=hEnv().design,V=planView();if(c.have>=c.need)return d.indoor_f;
 let lo=d.outdoor_f,hi=d.indoor_f;for(let i=0;i<V.held_steps&&hi-lo>V.held_tolerance_f;i++){const m=(lo+hi)/2;if(planEmit(c,m)>=c.ua*(m-d.outdoor_f))lo=m;else hi=m}
 return (lo+hi)/2}
// One room as Plan shows it: its state, the temperature it holds (shown as a whole degree; a short room never shows the
// indoor temperature) and the supply it needs (whole degree, rounded up; Infinity when no supply in range covers it).
function planRoom(c){const Tin=hEnv().design.indoor_f,held=planHeld(c),state=c.status==='ok'||c.status==='tight'?'holds':c.status;
 const shown=held==null?null:held>=Tin?Math.round(Tin):Math.min(Math.ceil(Tin)-1,Math.round(held));
 return {c,room:c.room,id:c.room.id,state,held,shown,need:c.minSupply==null?null:c.minSupply===Infinity?Infinity:Math.ceil(c.minSupply)}}
function planModel(phase=planPhase()){const ck=phaseChecks(phase),rooms=ck.checks.map(planRoom),heated=rooms.filter(r=>r.state!=='unheated'),by=s=>heated.filter(r=>r.state===s);
 const need=circuitNeeds(ck.checks),boiler=PLAN_CIRCUITS.map(k=>need[k]&&{k,...need[k]}).filter(Boolean).reduce((a,b)=>!a||b.minSupply>a.minSupply?b:a,null);
 return {phase,rooms,spare:ck.spare,heated,counts:{holds:by('holds'),short:by('short'),none:by('none'),unrated:by('unrated')},need,boiler}}
// Supplies move in config steps within the config range; Use rounds the lowest that works up to the next step.
function planSnap(v){const [lo,hi]=planRange(),s=planView().supply_step_f;return Math.min(hi,Math.max(lo,Math.round(v/s)*s))}
function planUseValue(min){const [lo,hi]=planRange(),s=planView().supply_step_f;return Math.min(hi,Math.max(lo,Math.ceil(min/s)*s))}
function planTicks(){const [lo,hi]=planRange(),t=planView().strip_tick_f,out=[];for(let v=Math.ceil(lo/t)*t;v<=hi+1e-9;v+=t)out.push(v);return out}
// What it takes to cover a room at the chosen supply: the EDR still missing and one section size from config.
function planCover(r){const c=r.c;if(!['short','none'].includes(r.state)||c.need==null)return null;const E=lib().emitters,V=planView().cover_with,t=E.types[V.type],Tin=hEnv().design.indoor_f;
 const mean=meanOf(supplies().radiators,false),perEdr=E.edr_btuh_per_ft2*Math.max(0,(mean-Tin)/(E.edr_mean_water_f-E.edr_room_f))**t.exponent,missing=c.need-(c.have||0);
 if(!(perEdr>0))return null;const edr=missing/perEdr,per=E.edr_per_section[t.table][V.count][V.height_in];
 return {edr,sections:Math.ceil(edr/per),count:V.count,height:V.height_in,table:t.table}}

// ---- what each piece shows ----
function planSize(rating){const t=lib().emitters.types[rating?.type],ref=radiatorRef(rating);if(!t||!ref)return null;const r=rating;
 if(t.basis==='edr_table')return r.count+(t.table==='column'?'-column ':'-tube ')+r.height_in+'″ × '+r.sections;
 if(t.basis==='edr')return t.label+' · '+fmt(+r.edr,1)+' ft²';if(t.basis==='rated_w_dt50')return t.label+' · '+fmt(+r.watts_dt50,0)+' W';
 if(t.basis==='per_ft_180')return t.label+' · '+fmt(+r.length_ft,1)+' ft';return t.label+' · '+fmt(+r.btuh,0)+' Btu/h'}
function planTitle(r){const n=roomName(r.room);return r.state==='holds'||r.state==='short'?n+' · Holds '+r.shown+'° · Needs '+planNeedText(r.need):r.state==='unheated'?n:n+' · '+PLAN_STATES[r.state]}
function planTile(r){const Tin=hEnv().design.indoor_f,title=planTitle(r);
 if(r.state==='holds')return {fill:'none',value:r.shown+'°',label:'',title};
 if(r.state==='short')return {fill:Tin-r.held>=planView().short_strong_f?'below2':'below1',value:r.shown+'°',mark:'−'+(Math.round(Tin)-r.shown)+'°',label:'Short',title};
 if(r.state==='none'||r.state==='unrated')return {fill:'none',value:'',label:PLAN_STATES[r.state],title};
 return {fill:'none',value:'',label:'',title}}
function planCard(r){return '<b>'+esc(roomName(r.room))+'</b>'+(r.state==='holds'||r.state==='short'?'<span>Holds <em class="'+r.state+'">'+r.shown+'°</em></span><span>Needs '+planNeedText(r.need)+' water</span>':r.state==='unheated'?'':'<span>'+PLAN_STATES[r.state]+'</span>')}

function planBar(M){const d=hEnv().design,sup=supplies(),[lo,hi]=planRange(),step=planView().supply_step_f,b=M.boiler;
 const field=(label,value,cls='')=>'<div class="plan-field '+cls+'"><span>'+label+'</span><div>'+value+'</div></div>';
 const ctl=k=>field(CIRCUIT_NAMES[k],'<button class="plan-nudge" data-action="plan-nudge:'+k+'" data-dir="-1" aria-label="'+CIRCUIT_NAMES[k]+' lower" '+(sup[k]<=lo?'disabled':'')+'>'+icon('minus')+'</button><label class="plan-supply-value"><input type="number" id="planSupply-'+k+'" data-plan-supply="'+k+'" min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+sup[k]+'" aria-label="'+CIRCUIT_NAMES[k]+' supply, °F">°</label><button class="plan-nudge" data-action="plan-nudge:'+k+'" data-dir="1" aria-label="'+CIRCUIT_NAMES[k]+' higher" '+(sup[k]>=hi?'disabled':'')+'>'+icon('plus')+'</button>','plan-supply');
 const use=PLAN_CIRCUITS.some(k=>M.need[k]&&M.need[k].minSupply!==Infinity);
 const lowest=field('Lowest that works','<b>'+(b?planNeedText(b.minSupply===Infinity?Infinity:Math.ceil(b.minSupply)):'–')+'</b>'+(b?'<button class="plan-room-link" data-plan-room="'+esc(b.room.id)+'">'+esc(roomName(b.room))+'</button>':'')+'<button class="plan-use" data-action="plan-use" '+(use?'':'disabled')+'>Use</button>','plan-lowest');
 return '<div class="plan-bar"><span class="plan-badge">Planning</span>'+field('Out','<b>'+fmt(d.outdoor_f,0)+' °F</b>')+field('In','<b>'+fmt(d.indoor_f,0)+'°</b>')+segment(PLAN_SCENARIOS,planScenario,'plan-scenario')+PLAN_CIRCUITS.map(ctl).join('')+lowest+'</div>'}
function planStatus(M){const C=M.counts,Tin=fmt(hEnv().design.indoor_f,0);
 const f=(k,label,value)=>{const list=C[k];return '<button class="plan-stat '+k+(list.length?'':' zero')+'" data-action="plan-step:'+k+'" '+(list.length?'':'disabled')+'><span>'+label+'</span><b>'+value+'</b>'+(list.length?'<span class="plan-stat-names" role="tooltip">'+list.map(r=>'<i>'+esc(roomName(r.room))+'</i>').join('')+'</span>':'')+'</button>'};
 return '<div class="plan-status">'+f('holds','Rooms holding '+Tin+'°',C.holds.length+' / '+M.heated.length)+f('short','Short',C.short.length)+f('none','No heat',C.none.length)+f('unrated','No size',C.unrated.length)+segment(PLAN_TABS,planTab,'plan-tab')+'</div>'}
function planStage(M){const tiles=Object.fromEntries(M.rooms.map(r=>[r.id,planTile(r)])),sel=roomSel&&tiles[roomSel]?roomSel:null;
 const outline=M.counts.none.filter(r=>/^[\w-]+$/.test(r.id)).map(r=>'.plan-stage [data-room="'+r.id+'"]{stroke:var(--plan-noheat);stroke-width:var(--plan-noheat-width)}').join('');
 return '<div class="plan-stage" data-phase="'+M.phase+'">'+(outline?'<style>'+outline+'</style>':'')+FloorPlan.svg(M.phase,{tile:r=>tiles[r.id]||{fill:'none',value:'',label:''},radiators:'cold',selectedId:sel,dashed:true})+'</div>'}
// The water temperature strip: one row per circuit on the config's supply range, a dot per room at the supply it needs,
// a line at the chosen supply. Dots right of the line are short; the rightmost dot sets the supply; rooms without sizes
// are listed at the row's end.
function planStrip(M){const sup=supplies(),[lo,hi]=planRange();
 const row=k=>{const rs=M.rooms.filter(r=>r.c.circuit===k&&r.need!=null),setter=rs.reduce((a,r)=>!a||r.c.minSupply>a.c.minSupply?r:a,null),nosize=M.counts.unrated.filter(r=>r.c.circuit===k);
  const dot=r=>{const short=r.c.minSupply>sup[k],cls=['plan-dot',short?'short':'',r===setter?'setter':'',r.id===roomSel?'selected':'',r.need===Infinity?'beyond':''].filter(Boolean).join(' '),x=r.need===Infinity?100:planX(r.c.minSupply);
   return '<button class="'+cls+'" style="left:'+(r.need===Infinity?'calc(100% + var(--plan-beyond))':x.toFixed(2)+'%')+'" data-plan-room="'+esc(r.id)+'" aria-label="'+esc(roomName(r.room))+' · '+planNeedText(r.need)+'"><i></i></button>'+
    (short||r===setter?'<span class="plan-dot-label'+(short?' short':'')+(r===setter?' setter':'')+'" style="left:'+(r.need===Infinity?'calc(100% + var(--plan-beyond))':x.toFixed(2)+'%')+'">'+esc(roomName(r.room))+'</span>':'')};
  return '<div class="plan-strip-row" data-circuit="'+k+'"><span class="plan-strip-name">'+CIRCUIT_NAMES[k]+'</span><div class="plan-strip-track" data-plan-track="'+k+'"><i class="plan-strip-base"></i>'+
   '<span class="plan-line" data-plan-line="'+k+'" role="slider" tabindex="0" aria-label="'+CIRCUIT_NAMES[k]+' supply" aria-valuemin="'+lo+'" aria-valuemax="'+hi+'" aria-valuenow="'+sup[k]+'" style="left:'+planX(sup[k]).toFixed(2)+'%"></span>'+rs.map(dot).join('')+'</div>'+
   '<div class="plan-strip-nosize">'+(nosize.length?'<span>No size</span>'+nosize.map(r=>'<button class="plan-room-link'+(r.id===roomSel?' selected':'')+'" data-plan-room="'+esc(r.id)+'">'+esc(roomName(r.room))+'</button>').join(''):'')+'</div></div>'};
 return '<div class="plan-strip" role="group" aria-label="Water temperature each room needs">'+PLAN_CIRCUITS.map(row).join('')+
  '<div class="plan-strip-axis"><span class="plan-strip-name"></span><div class="plan-strip-ticks">'+planTicks().map(v=>'<span style="left:'+planX(v).toFixed(2)+'%">'+fmt(v,0)+'</span>').join('')+'<em>°F</em></div><div class="plan-strip-nosize"></div></div></div>'}
function planSchedule(M){const rows=[];
 for(const r of M.rooms){if(r.state==='unheated')continue;const c=r.c,first=()=>rows.filter(x=>x.r===r).length===0,holds=()=>first()?(r.state==='holds'||r.state==='short'?'<span class="'+r.state+'">'+r.shown+'°</span>':'<span class="quiet">'+PLAN_STATES[r.state]+'</span>'):'';
  if(c.radiant){const p=c.radiant.p;rows.push({r,html:'<td>'+esc(p.label)+(c.radiant.planned?' <small class="quiet">planned</small>':'')+'</td><td>'+fmt(c.area*p.coverage,0)+' ft²</td><td>–</td><td>'+planBtu(c.have)+'</td><td>'+holds()+'</td>'});continue}
  if(!c.rads.length){rows.push({r,html:'<td class="quiet">None</td><td></td><td></td><td></td><td>'+holds()+'</td>'});continue}
  c.rads.forEach((x,i)=>{const ref=radiatorRef(x.unit.rating),size=planSize(x.unit.rating);rows.push({r,html:'<td>'+(x.index+1)+(x.moved?' <small class="plan-whatif">What-if</small>':'')+'</td><td>'+(size?esc(size):'<span class="quiet">No size</span>')+'</td><td>'+(ref?.edr?fmt(ref.edr,1):'–')+'</td><td>'+(c.outs[i]==null?'–':planBtu(c.outs[i]))+'</td><td>'+holds()+'</td>'})})}
 return '<div class="plan-schedule"><table class="table compact"><thead><tr><th>Room</th><th>Radiator</th><th>Size</th><th>EDR, ft²</th><th>Output, Btu/h</th><th>Holds</th></tr></thead><tbody>'+
  rows.map((x,i)=>'<tr class="clickable'+(x.r.id===roomSel?' selected':'')+(rows[i-1]?.r===x.r?' cont':'')+'" tabindex="0" data-plan-room="'+esc(x.r.id)+'"><td>'+(rows[i-1]?.r===x.r?'':esc(roomName(x.r.room)))+'</td>'+x.html+'</tr>').join('')+'</tbody></table></div>'}

// ---- the side panel ----
const planRow=(label,value,cls='')=>'<div class="plan-row '+cls+'"><span>'+label+'</span><b>'+value+'</b></div>';
function planRoomPanel(r,M){const c=r.c,L=lib(),dT=designDelta(),renovation=M.phase!==installedPhase();
 const head='<div class="plan-panel-head"><div><h2>'+esc(roomName(r.room))+'</h2><span>'+esc(FLOOR_NAMES[r.room.level]||'')+'</span></div><button class="icon-btn" data-action="plan-close" aria-label="Close">'+icon('close')+'</button></div>'+
  '<div class="plan-answer"><div><span>Holds</span><b class="'+r.state+'">'+(r.shown!=null?r.shown+'°':esc(r.state==='unheated'?'Unheated':PLAN_STATES[r.state]))+'</b></div><div><span>Needs</span><b>'+planNeedText(r.need)+'</b>'+(r.need!=null?'<small>water</small>':'')+'</div></div>';
 if(r.state==='unheated')return head;
 const parts=c.load&&!c.learned?[['walls','Walls and windows',c.load.walls*dT],['air','Air leakage',c.load.air*dT],['ceiling','Ceiling',c.load.ceiling*dT]].filter(p=>p[2]>0):[];
 const P=L.loads[M.phase],ach=fmt(P.air_changes_per_hour,2)+' ACH',ceilR=c.load?.ceiling?'R-'+fmt(1/P.ceiling_u,0)+' ceiling':null;
 const load='<section class="plan-sec"><h3>Design load</h3><div class="plan-load"><b>'+planBtu(c.need)+'</b><small>Btu/h</small><span class="plan-basis">'+esc(ROOM_SOURCES[c.source]||'')+'</span></div>'+(c.ua!=null?'<div class="plan-load-ua">'+fmt(c.ua,0)+' Btu/h·°F</div>':'')+
  (parts.length?'<div class="plan-stack" role="img" aria-label="Design load by part">'+parts.map(p=>'<i class="'+p[0]+'" style="flex:'+p[2].toFixed(1)+'"></i>').join('')+'</div>'+parts.map(p=>'<div class="plan-row part"><span><i class="plan-swatch '+p[0]+'"></i>'+p[1]+'</span><b>'+planBtu(p[2])+'</b></div>').join(''):'')+
  (c.learned?'':'<div class="plan-assume"><button class="plan-chip" data-action="plan-tab:envelope">'+ach+'</button>'+(ceilR?'<button class="plan-chip" data-action="plan-tab:envelope">'+ceilR+'</button>':'')+'</div>')+'</section>';
 return head+load+planEmitters(r,M)+planCoverSec(r)+(renovation&&r.room.heated!==false?planMoveHere(r,M):'')}
function planEmitters(r,M){const c=r.c,Tin=hEnv().design.indoor_f,tr=roomById(r.id,installedPhase()),em=tr?.zone?zoneEmitter(tr.zone):null,editing=!!em&&emitterDraft?.emitter===em.id&&emitterDraft.room===r.id;
 const canEdit=!!em&&(M.phase===installedPhase()||r.room.emitters==='zone');let body='';
 if(editing&&emitterDraft.radiant){const p=emitterRadiant(em);body='<div class="plan-emit"><div class="plan-emit-head"><b>'+esc(p.label)+'</b></div><div class="rating-form">'+[['cover_r','Cover R',p.cover_r],['coverage','Heated share',p.coverage],['max_floor_f','Surface limit, °F',p.max_floor_f]].map(([f,l,v])=>'<label class="house-field"><span>'+l+'</span><input type="number" step="any" min="0" data-radiant="'+f+'" value="'+v+'"></label>').join('')+'</div></div>'}
 else if(editing){body=emitterDraft.units.map((u,i)=>{const key=em.id+'#'+(u.id||i),away=M.phase!==installedPhase()&&renoMoves[key]&&renoMoves[key]!==r.id?roomById(renoMoves[key],M.phase):null;
   return '<div class="plan-emit editing"><div class="plan-emit-head"><b>Radiator '+(i+1)+'</b>'+(away?'<small class="plan-whatif">'+esc(roomName(away))+' · What-if</small>':'')+'<span class="plan-emit-tools"><button class="icon-btn" data-action="unit-place:'+i+'" title="Place" aria-label="Place radiator '+(i+1)+' on the plan">'+icon('fit')+'</button><button class="icon-btn" data-action="unit-remove:'+i+'" title="Remove" aria-label="Remove radiator '+(i+1)+'">'+icon('close')+'</button></span></div>'+ratingForm(u,i)+'</div>'}).join('')+
   '<button class="btn plan-add'+(placing===true?' active':'')+'" data-action="unit-add">'+icon('plus')+(placing===true?'Placing':'Add radiator')+'</button>'}
 else if(c.radiant){const p=c.radiant.p;body='<div class="plan-emit"><div class="plan-emit-head"><b>'+esc(p.label)+'</b>'+(c.radiant.planned?'<small class="quiet">Planned</small>':'')+'</div>'+planRow('Heated area',fmt(c.area*p.coverage,0)+' ft²')+planRow('Output',planBtu(c.have)+' <small>Btu/h</small>')+(c.floorF!=null?planRow('Floor surface',fmt(c.floorF,0)+'° <small>limit '+fmt(p.max_floor_f,0)+'°</small>'):'')+'</div>'}
 else body=c.rads.map((x,i)=>{const size=planSize(x.unit.rating),out=c.outs[i],old=oldRuleOutput(x.unit.rating,c.mean,Tin),from=x.moved?(x.home?roomName(x.home):zone(x.zone.id)?.name||''):'';
   return '<div class="plan-emit'+(x.moved?' moved':'')+'"><div class="plan-emit-head"><b>Radiator '+(x.index+1)+'</b>'+(x.moved?'<small class="plan-whatif">'+esc(from)+' · What-if</small><button class="icon-btn" data-action="plan-unmove" data-key="'+esc(x.key)+'" title="Return" aria-label="Return radiator to '+esc(from)+'">'+icon('close')+'</button>':'<small class="quiet">'+esc(kindLabel(SIDE_NAME[x.unit.wall]||''))+' wall</small>')+'</div>'+
    planRow(size?esc(size):'<span class="quiet">No size</span>',out==null?'–':planBtu(out)+' <small>Btu/h</small>')+(old!=null?planRow('Old rule',planBtu(old),'old'):'')+'</div>'}).join('')||'<div class="plan-empty">None</div>';
 const token=editing&&mode==='local'&&live?.backend==='timescaledb'?'<label class="house-field"><span>Local admin token</span><input type="password" id="roomToken" autocomplete="off"></label>':'';
 const tools=editing?'<div class="plan-actions">'+token+'<button class="btn" data-action="emit-cancel">Discard</button><button class="btn primary" data-action="emit-save">'+icon('check')+'Save sizes</button></div>':canEdit&&!emitterDraft?'<div class="plan-actions"><button class="btn" data-action="emit-edit:'+esc(r.id)+'">'+icon('edit')+(emitterRadiant(em)?'Edit floor':'Edit sizes')+'</button></div>':'';
 return '<section class="plan-sec"><h3>'+(c.radiant||editing&&emitterDraft.radiant?'Floor':'Radiators')+'</h3>'+body+tools+'</section>'}
function planCoverSec(r){const x=planCover(r);if(!x)return '';const kind=x.table==='column'?'-column ':'-tube ';
 return '<section class="plan-sec"><h3>To cover it</h3><div class="plan-cover"><b>+'+fmt(Math.ceil(x.edr),0)+' ft² EDR</b><span>≈ '+x.count+kind+x.height+'″ × '+x.sections+'</span></div></section>'}
function planMoveHere(r,M){const others=M.rooms.filter(o=>o.id!==r.id).flatMap(o=>o.c.rads.map(x=>({x,label:roomName(o.room)+' · '+(x.index+1)}))).concat(M.spare.map(x=>({x,label:'Spare · '+(zone(x.zone.id)?.name||x.zone.id)+' '+(x.index+1)})));
 const moves=Object.keys(renoMoves).length;
 return '<section class="plan-sec"><h3>Move a radiator here <small class="plan-whatif">What-if</small></h3>'+(others.length?'<label class="house-field"><select data-plan-move-here="'+esc(r.id)+'" aria-label="Move a radiator here"><option value="">Radiator</option>'+others.map(o=>'<option value="'+esc(o.x.key)+'">'+esc(o.label)+'</option>').join('')+'</select></label>':'<div class="plan-empty">None</div>')+
  (moves?'<div class="plan-actions"><button class="btn" data-action="house-moves-reset">Reset moves <small>'+moves+'</small></button></div>':'')+'</section>'}
function planHousePanel(M){const sec=k=>{const n=M.need[k],rs=M.rooms.filter(r=>r.c.circuit===k&&(r.c.radiant||r.c.rads.length)),unr=rs.filter(r=>r.state==='unrated').length;
  return '<section class="plan-sec"><h3>'+CIRCUIT_NAMES[k]+'</h3>'+planRow('Lowest that works',n?planNeedText(n.minSupply===Infinity?Infinity:Math.ceil(n.minSupply)):'–')+(n?planRow('Set by','<button class="plan-room-link" data-plan-room="'+esc(n.room.id)+'">'+esc(roomName(n.room))+'</button>'):'')+planRow('Rooms',rs.length)+(unr?planRow('No size',unr):'')+'</section>'};
 const spare=M.phase!==installedPhase()&&M.spare.length?'<section class="plan-sec"><h3>Spare <small class="plan-whatif">What-if</small></h3>'+M.spare.map(x=>'<label class="house-field"><span>'+esc(zone(x.zone.id)?.name||x.zone.id)+' · '+(x.index+1)+'</span><select data-move="'+esc(x.key)+'"><option value="">Not used</option>'+phaseRooms(M.phase).filter(r=>r.heated!==false).map(r=>'<option value="'+esc(r.id)+'">'+esc(roomName(r))+'</option>').join('')+'</select></label>').join('')+'</section>':'';
 const moves=M.phase!==installedPhase()&&Object.keys(renoMoves).length?'<section class="plan-sec"><div class="plan-actions"><button class="btn" data-action="house-moves-reset">Reset moves <small>'+Object.keys(renoMoves).length+'</small></button></div></section>':'';
 return '<div class="plan-panel-head"><div><h2>Circuits</h2><span>'+esc(PLAN_SCENARIOS.find(s=>s[0]===planScenario)[1])+'</span></div></div>'+PLAN_CIRCUITS.map(sec).join('')+spare+moves}

// ---- Envelope tab: the House page's 3D heat-loss and sun views, with the what-if assumptions and sun by facade ----
function planEnvStage(){return '<div class="plan-stage plan-env"><div id="houseCanvas" class="house-canvas" aria-label="3D model of the house"></div><div class="plan-env-bar">'+segment([['loss','Heat loss'],['sun','Sun']],houseLayer,'plan-env')+'</div>'+
 '<div class="house-views">'+[['iso','3D'],['front','Front'],['left','South'],['back','Back'],['top','Top']].map(([v,t])=>'<button class="btn-ghost" data-action="house-view:'+v+'">'+t+'</button>').join('')+'</div><div class="house-compass" title="North"><i id="houseCompass"><b>N</b></i></div></div>'}
function planEnvPanel(M){const e=hEnv(),c=houseCase(M.phase),dT=designDelta(),sun=houseLayer==='sun';
 if(selected?.startsWith('el:'))return planSurfacePanel(selected.slice(3),M);
 const ramp=(layer,max,unit)=>'<div class="plan-ramp"><i style="background:linear-gradient(90deg,'+HOUSE_RAMP[layer].join(',')+')"></i><div><span>0</span><span>'+fmt(max/2,0)+'</span><span>'+fmt(max,0)+'+</span></div><small>'+unit+'</small></div>';
 const groups=c?Object.keys(e.groups).filter(g=>c.groups[g]>0.05):[],gmax=Math.max(1,...groups.map(g=>c.groups[g]));
 const loss=c?'<section class="plan-sec"><h3>Heat loss</h3><div class="plan-load"><b>'+fmt(c.total,0)+'</b><small>Btu/h·°F</small></div>'+planRow('At design',planBtu(c.total*dT)+' <small>Btu/h</small>')+
  groups.map(g=>'<button class="plan-group'+(houseGroup===g?' active':'')+'" data-action="house-group:'+g+'" aria-pressed="'+(houseGroup===g)+'"><span>'+esc(e.groups[g])+'</span><i style="width:'+(c.groups[g]/gmax*100).toFixed(1)+'%"></i><b>'+fmt(c.groups[g],0)+'</b></button>').join('')+(sun?'':ramp('loss',LOSS_MAX,'Btu/h·ft² at design'))+'</section>':'';
 const order=Object.keys(HOUSE_UNKNOWNS).filter(k=>k in e.unknowns).concat(Object.keys(e.unknowns).filter(k=>!(k in HOUSE_UNKNOWNS)));
 const whatif='<section class="plan-sec"><div class="plan-sec-head"><h3>What if</h3><button class="link-button" data-action="house-reset">Reset</button></div>'+order.map(k=>'<label class="house-field"><span>'+esc(HOUSE_UNKNOWNS[k]?.[0]||kindLabel(k))+'</span><select data-house-unknown="'+esc(k)+'">'+e.unknowns[k].map(o=>{const x=houseCase(M.phase,{...houseChoice,[k]:o});return '<option value="'+esc(o)+'" '+(houseChoice[k]===o?'selected':'')+'>'+esc(unknownLabel(k,o))+(o===e.base[k]?' (assumed)':'')+' · '+fmt(x?.total,0)+'</option>'}).join('')+'</select></label>').join('')+
  planRow('Air changes',fmt(lib().loads[M.phase].air_changes_per_hour,2)+' ACH')+planRow('Ceiling','R-'+fmt(1/lib().loads[M.phase].ceiling_u,0))+'</section>';
 const s=hSolar(),h=hHouse();let sunSec='';
 if(sun&&!s)sunSec='<section class="plan-sec"><h3>Sun by facade</h3><div class="plan-empty">No solar snapshot</div></section>';
 else if(sun){const ph=s.phases[M.phase],w=Object.values(ph.windows).filter(x=>x.boundary==='outdoors'||x.boundary==='basement'),sides=Object.keys(h.facades).map(k=>({f:h.facades[k],v:['open_sky','self_shaded','with_neighbours'].map(q=>w.filter(x=>x.side===k).reduce((a,x)=>a+x.kwh[q],0))})),max=Math.max(1,...sides.map(x=>x.v[0]));
  sunSec='<section class="plan-sec"><h3>Sun by facade <small>kWh</small></h3>'+sides.map(x=>'<div class="sun-row"><span>'+esc(x.f.label)+' <small>'+fmt(x.f.faces_deg,0)+'° '+compass(x.f.faces_deg)+'</small></span><div class="sun-bar"><i class="open" style="width:'+(x.v[0]/max*100)+'%"></i><i class="self" style="width:'+(x.v[1]/max*100)+'%"></i><i class="real" style="width:'+(x.v[2]/max*100)+'%"></i></div><b>'+fmt(x.v[2],0)+'</b></div>').join('')+
  '<div class="sun-legend"><span><i class="real"></i>With neighbours</span><span><i class="self"></i>House shades itself</span><span><i class="open"></i>Open sky</span></div>'+planRow('Into heated rooms',fmt(ph.into_house_kwh.with_neighbours,0)+' <small>kWh</small>')+planRow('Largest hour',planBtu(ph.peak_btuh)+' <small>Btu/h</small>')+ramp('sun',sunScaleMax(),'kWh/ft² in January')+'</section>'}
 const src=houseData?.envelope?'<section class="plan-sec">'+planRow('Model',esc(new Date(houseData.envelope.computed_at).toLocaleDateString()))+(s?planRow('Weather',esc(new Date(s.period.start).toLocaleString('en-US',{month:'short',year:'numeric',timeZone:'UTC'}))):'')+'</section>':'';
 return '<div class="plan-panel-head"><div><h2>Envelope</h2><span>'+esc(PLAN_SCENARIOS.find(x=>x[0]===planScenario)[1])+'</span></div></div>'+(sun?sunSec+loss:loss)+whatif+src}
function planSurfacePanel(key,M){const els=houseElements(key,M.phase),w=solarWindows(M.phase)[key.startsWith('window:')?key.slice(7):''],dT=designDelta(),side=hHouse()?.facades[key.split(':')[1]];
 const body=els.map(el=>{const v=pickValue(el);return '<section class="plan-sec">'+(els.length>1?'<h3>'+esc(el.boundary==='house_sunroom'?'Toward the sunroom':el.boundary==='sunroom_outdoors'?'Sunroom to outdoors':'To outdoors')+'</h3>':'')+(v.area_ft2!=null?planRow('Area',fmt(v.area_ft2,0)+' ft²'):'')+(v.u!=null?planRow('U-value',fmt(v.u,3)+' <small>R-'+fmt(1/v.u,1)+'</small>'):'')+planRow('UA',fmt(v.ua,1)+' <small>Btu/h·°F</small>')+planRow('At design',planBtu(v.ua*dT)+' <small>Btu/h</small>')+el.depends.map(k=>planRow(esc(HOUSE_UNKNOWNS[k]?.[0]||k),esc(unknownLabel(k,houseChoice[k])))).join('')+'</section>'}).join('');
 const sun=w?'<section class="plan-sec"><h3>Sun · January <small>kWh</small></h3>'+planRow('With neighbours',fmt(w.kwh.with_neighbours,1))+planRow('House shading only',fmt(w.kwh.self_shaded,1))+planRow('Open sky',fmt(w.kwh.open_sky,1))+'</section>':'';
 return '<div class="plan-panel-head"><div><h2>'+esc(elementLabel(key))+'</h2><span>'+(side?'Faces '+fmt(side.faces_deg,0)+'° '+compass(side.faces_deg):'')+'</span></div><button class="icon-btn" data-action="plan-el-close" aria-label="Close">'+icon('close')+'</button></div>'+(body||sun?body+sun:'<div class="plan-empty">No heat path</div>')}

// ---- page ----
function planSelect(id){roomSel=id||null;planPanelScroll=0;if(selected?.startsWith('el:'))selected=null;render()}
function planNotReady(){return '<section class="plan-mode plan-wait"><div class="plan-main"><div class="plan-bar"><span class="plan-badge">Planning</span><span class="plan-state">'+(houseLoading||houseFor!==mode?'Loading':houseError?'House model unavailable':'No house snapshot')+'</span></div></div></section>'}
VIEWS.plan={usesHouse:true,
 render(){if(!needHouse())return planNotReady();const M=planLast=planModel();
  setRoute(planScenario+(roomSel&&M.rooms.some(r=>r.id===roomSel)?'/'+roomSel:''));
  if(planTab==='envelope'){housePhase=M.phase;if(!['loss','sun'].includes(houseLayer))houseLayer='loss'}else if(selected?.startsWith('el:'))selected=null;
  const sel=roomSel&&M.rooms.find(r=>r.id===roomSel),panel=planTab==='envelope'?planEnvPanel(M):sel?planRoomPanel(sel,M):planHousePanel(M);
  const main=planTab==='envelope'?planEnvStage():(planTab==='schedule'?planSchedule(M):planStage(M))+planStrip(M);
  return '<section class="plan-mode tab-'+planTab+'"><div class="plan-main">'+planBar(M)+planStatus(M)+main+'<div class="plan-hover" hidden></div></div><aside class="plan-panel" aria-label="Selection">'+panel+'</aside></section>'},
 after(){$('.app')?.classList.remove('inspecting');const p=$('.plan-panel');if(p){p.scrollTop=planPanelScroll;p.addEventListener('scroll',()=>{planPanelScroll=p.scrollTop},{passive:true})}
  $('.plan-strip')?.addEventListener('pointerdown',planDragStart);planLanes();
  if(planFocusLine){$('[data-plan-line="'+planFocusLine+'"]')?.focus({preventScroll:true});planFocusLine=null}
  if(planTab==='envelope'&&$('#houseCanvas'))mountHouse().then(()=>{const h=$('#houseCanvas');if(h&&H3&&page==='plan'&&planTab==='envelope')H3.attach(h)})},
 route(rest){const [s,id]=String(rest||'').split('/');if(s==='today'||s==='renovation'){planScenario=s;roomSel=id||null}},
 drawer(over,app){over.innerHTML='';app?.classList.remove('inspecting');const p=$('.plan-panel');if(p&&planLast&&planTab==='envelope')p.innerHTML=planEnvPanel(planLast)},
 click(e){const t=e.target;if(placing&&emitterDraft&&t.closest?.('svg.house-plan'))return false;
  if(Date.now()-planDragEnd<PLAN_UI.clickAfterDragMs&&t.closest?.('.plan-strip'))return true;
  const room=t.closest?.('[data-plan-room]')||(planTab==='plan'?t.closest?.('.plan-stage [data-room]'):null);
  if(room){planSelect(room.dataset.planRoom||room.dataset.room);return true}
  if(planTab==='plan'&&t.closest?.('.plan-stage, .plan-strip')&&!t.closest('button,input,select,a,label')){if(roomSel)planSelect(null);return true}
  return false},
 actions:{
  'plan-scenario'(v){planScenario=v;render()},
  'plan-tab'(v){planTab=v;if(v!=='envelope'&&selected?.startsWith('el:'))selected=null;planPanelScroll=0;render();if(v==='envelope')H3?.view(houseLayer==='sun'?'sun':'iso')},
  'plan-env'(v){houseLayer=v;render();H3?.view(v==='sun'?'sun':'iso')},
  'plan-nudge'(k,e,b){supplies()[k]=planSnap(supplies()[k]+Number(b.dataset.dir)*planView().supply_step_f);render()},
  'plan-use'(){const M=planModel();for(const k of PLAN_CIRCUITS){const n=M.need[k];if(n&&n.minSupply!==Infinity)supplies()[k]=planUseValue(n.minSupply)}render()},
  'plan-step'(k){const list=planModel().counts[k]||[];if(!list.length)return;const at=list.findIndex(r=>r.id===roomSel),i=at>=0?(at+1)%list.length:((planStep[k]??-1)+1)%list.length;planStep[k]=i;planSelect(list[i].id)},
  'plan-close'(){planSelect(null)},
  'plan-el-close'(){selected=null;render()},
  'plan-unmove'(v,e,b){setMove(b.dataset.key,'');render()}},
 change(e){const t=e.target;if(t.dataset?.planSupply){supplies()[t.dataset.planSupply]=planSnap(Number(t.value));render();return true}
  if(t.dataset?.planMoveHere!==undefined){const key=t.value,to=t.dataset.planMoveHere;if(key){const x=radiatorsByRoom(planPhase());const home=[...Object.values(x.out).flat(),...x.spare].find(y=>y.key===key)?.home;setMove(key,home?.id===to?'':to)}render();return true}
  return false},
 input(e){return !!e.target.dataset?.planSupply},
 keydown(e){const t=e.target;
  if(e.key==='Escape'&&!placing&&!emitterDraft&&!modalOpen){if(selected?.startsWith('el:')){selected=null;render();return true}if(roomSel){planSelect(null);return true}return false}
  const line=t.closest?.('[data-plan-line]');if(line&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();const k=line.dataset.planLine,[lo,hi]=planRange(),s=planView().supply_step_f;
   supplies()[k]=e.key==='Home'?lo:e.key==='End'?hi:planSnap(supplies()[k]+(e.key==='ArrowLeft'||e.key==='ArrowDown'?-s:s));planFocusLine=k;render();return true}
  if((e.key==='Enter'||e.key===' ')&&t.matches?.('tr[data-plan-room]')){e.preventDefault();planSelect(t.dataset.planRoom);return true}
  return false},
 hover(e,entering){const card=$('.plan-hover');if(!card||!planLast)return;const el=e.target.closest?.('.plan-stage [data-room], .plan-dot');
  if(!entering){if(el&&!el.contains(e.relatedTarget))card.hidden=true;return}if(!el)return;const r=planLast.rooms.find(x=>x.id===(el.dataset.room||el.dataset.planRoom));if(!r){card.hidden=true;return}
  card.innerHTML=planCard(r);card.hidden=false;const host=card.parentElement.getBoundingClientRect(),b=el.getBoundingClientRect(),cw=card.offsetWidth,ch=card.offsetHeight;
  let x=b.right-host.left+PLAN_UI.gapPx;if(x+cw>host.width)x=b.left-host.left-cw-PLAN_UI.gapPx;card.style.left=Math.max(0,x)+'px';const sy=card.parentElement.scrollTop;card.style.top=(sy+Math.max(0,Math.min(host.height-ch,b.top-host.top+b.height/2-ch/2)))+'px'}};

// Dragging the supply line, or pressing anywhere on a row's track, sets that circuit's supply.
function planDragStart(ev){const track=ev.target.closest('[data-plan-track]');if(!track||ev.target.closest('[data-plan-room]')||ev.button>0)return;ev.preventDefault();const k=track.dataset.planTrack;
 const to=e=>{const t=$('[data-plan-track="'+k+'"]');if(!t)return;const r=t.getBoundingClientRect(),[lo,hi]=planRange(),v=planSnap(lo+(e.clientX-r.left)/r.width*(hi-lo));if(v!==supplies()[k]){supplies()[k]=v;render()}};
 const up=()=>{planDragEnd=Date.now();document.removeEventListener('pointermove',to);document.removeEventListener('pointerup',up)};
 to(ev);document.addEventListener('pointermove',to);document.addEventListener('pointerup',up)}
// Strip labels sit beside their dot on the side away from the supply line (short rooms to the right of it, the
// setting room to the left) unless that side runs out of track; then each takes the first lane, above or below the
// dots, where it clears the label before it.
function planLanes(){for(const row of $$('.plan-strip-track')){const ln=$('.plan-line',row),line=ln?ln.offsetLeft+ln.offsetWidth/2:0,W=row.offsetWidth,lanes=[-Infinity,-Infinity],labels=$$('.plan-dot-label',row);
 for(const l of labels){const x=l.offsetLeft,w=l.offsetWidth;let end=x<line&&!l.classList.contains('short');if(!end&&x+w>W)end=true;else if(end&&x-w<0)end=false;l.classList.toggle('end',end)}
 for(const {l,b} of labels.map(l=>({l,b:l.getBoundingClientRect()})).sort((p,q)=>p.b.left-q.b.left)){let i=lanes.findIndex(e=>b.left>e+PLAN_UI.gapPx);if(i<0)i=lanes.indexOf(Math.min(...lanes));lanes[i]=b.right;l.classList.toggle('below',i===1)}}}
