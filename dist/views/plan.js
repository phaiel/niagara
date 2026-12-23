'use strict';
// Plan: design-day mode. Spec: docs/design-reasoning.md, "Plan mode: the components".
// Which rooms fall short on the design day, today or after the renovation, and what water temperature the house needs.
// The physics is the House page's design check (roomCheck, radiatorOutput, radiantFlux, roomLoad, circuitNeeds); this
// view adds the temperature each room holds, the water temperature strip, the schedule and the layout. Its tunables are
// [design.view] in analytics/config/rooms_plan.toml, read through lib().design.view.
const PLAN_STATES={holds:'Holds',short:'Short',none:'No heat',unrated:'–'};
const PLAN_UI={gapPx:6};   // px between a room and its hover card
let planPanelScroll=0,planLast=null;

const planPhase=()=>curHouse().phase;
const planView=()=>lib().design.view;
const planRange=()=>lib().design.supply_range_f;
const planBtu=v=>v==null?'–':fmt(Math.round(v/10)*10,0);
const planNeedText=n=>n==null?'–':n===Infinity?'> '+fmt(planRange()[1],0)+'°':n+'°';

// ---- the numbers ----
// Output of a room's emitters, Btu/h, at the design supply (the check's mean water) with the room at roomF.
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
 return {phase,rooms,spare:ck.spare,heated,counts:{holds:by('holds'),short:by('short'),none:by('none'),unrated:by('unrated')},need:circuitNeeds(ck.checks)}}
// Supplies move in config steps within the config range; Use rounds the lowest that works up to the next step.
// What it takes to cover a room at the design supply: the EDR still missing and one section size from config.
function planCover(r){const c=r.c;if(!['short','none'].includes(r.state)||c.need==null)return null;const E=lib().emitters,V=planView().cover_with,t=E.types[V.type],Tin=hEnv().design.indoor_f;
 const mean=meanOf(supplies().radiators,false),perEdr=E.edr_btuh_per_ft2*Math.max(0,(mean-Tin)/(E.edr_mean_water_f-E.edr_room_f))**t.exponent,missing=c.need-(c.have||0);
 if(!(perEdr>0))return null;const edr=missing/perEdr,per=E.edr_per_section[t.table][V.count][V.height_in];
 return {edr,sections:Math.ceil(edr/per),count:V.count,height:V.height_in,table:t.table}}

// ---- what each piece shows ----
function planSize(rating){const t=lib().emitters.types[rating?.type],ref=radiatorRef(rating);if(!t||!ref)return null;const r=rating;
 if(t.basis==='edr_table')return r.count+(t.table==='column'?'-column ':'-tube ')+r.height_in+'″ × '+r.sections;
 if(t.basis==='edr')return t.label+' · '+fmt(+r.edr,1)+' ft²';if(t.basis==='rated_w_dt50')return t.label+' · '+fmt(+r.watts_dt50,0)+' W';
 if(t.basis==='per_ft_180')return t.label+' · '+fmt(+r.length_ft,1)+' ft';return t.label+' · '+fmt(+r.btuh,0)+' Btu/h'}
function planTitle(r){const n=roomName(r.room);return r.state==='holds'||r.state==='short'?n+' · Holds '+r.shown+'° · Needs '+planNeedText(r.need):r.state==='unheated'||r.state==='unrated'?n:n+' · '+PLAN_STATES[r.state]}
function planTile(r){const Tin=hEnv().design.indoor_f,title=planTitle(r);
 if(r.state==='holds')return {fill:'none',value:r.shown+'°',label:'',title};
 if(r.state==='short')return {fill:Tin-r.held>=planView().short_strong_f?'below2':'below1',value:r.shown+'°',mark:'−'+(Math.round(Tin)-r.shown)+'°',label:'',title};
 if(r.state==='none')return {fill:'none',value:'',label:PLAN_STATES.none,outline:'cool',title};
 if(r.state==='unrated')return {fill:'none',value:'',label:'',title};
 return {fill:'none',value:'',label:'',title}}
function planCard(r){return '<b>'+esc(roomName(r.room))+'</b>'+(r.state==='holds'||r.state==='short'?'<span>Holds <em class="'+esc(r.state)+'">'+esc(r.shown)+'°</em></span><span>Needs '+esc(planNeedText(r.need))+' water</span>':r.state==='unheated'||r.state==='unrated'?'':'<span>'+PLAN_STATES[r.state]+'</span>')}

function planBar(M){return '<div class="plan-bar"><h1>Coldest day <small>'+esc(fmt(hEnv().design.outdoor_f,0))+' °F outside</small></h1></div>'}
function planStage(M){const tiles=Object.fromEntries(M.rooms.map(r=>[r.id,planTile(r)])),sel=roomSel&&tiles[roomSel]?roomSel:null;
 return '<div class="plan-stage" data-phase="'+esc(M.phase)+'">'+FloorPlan.svg(M.phase,{tile:r=>tiles[r.id]||{fill:'none',value:'',label:''},radiators:'cold',selectedId:sel,dashed:true,stack:FloorPlan.narrow()})+'</div>'}
// ---- the side panel ----
const planRow=(label,value,cls='')=>'<div class="plan-row '+esc(cls)+'"><span>'+label+'</span><b>'+value+'</b></div>';
function planRoomPanel(r,M){const c=r.c,L=lib(),dT=designDelta(),renovation=M.phase!==installedPhase();
 const head='<div class="plan-panel-head"><div><h2>'+esc(roomName(r.room))+'</h2><span>'+esc(FLOOR_NAMES[r.room.level]||'')+'</span></div><button class="icon-btn" data-action="plan-close" aria-label="Close">'+icon('close')+'</button></div>'+
  '<div class="plan-answer"><div><span>Holds</span><b class="'+esc(r.state)+'">'+(r.shown!=null?esc(r.shown)+'°':esc(r.state==='unheated'?'Unheated':PLAN_STATES[r.state]))+'</b></div><div><span>Needs</span><b>'+esc(planNeedText(r.need))+'</b>'+(r.need!=null?'<small>water</small>':'')+'</div></div>';
 if(r.state==='unheated')return head;
 const parts=c.load&&!c.learned?[['walls','Walls and windows',c.load.walls*dT],['air','Air leakage',c.load.air*dT],['ceiling','Ceiling',c.load.ceiling*dT]].filter(p=>p[2]>0):[];
 const P=L.loads[M.phase],ach=fmt(P.air_changes_per_hour,2)+' ACH',ceilR=c.load?.ceiling?'R-'+fmt(1/P.ceiling_u,0)+' ceiling':null;
 const load='<section class="plan-sec"><h3>Design load</h3><div class="plan-load"><b>'+esc(planBtu(c.need))+'</b><small>Btu/h</small><span class="plan-basis">'+esc(ROOM_SOURCES[c.source]||'')+'</span></div>'+(c.ua!=null?'<div class="plan-load-ua">'+esc(fmt(c.ua,0))+' Btu/h·°F</div>':'')+
  (parts.length?'<div class="plan-stack" role="img" aria-label="Design load by part">'+parts.map(p=>'<i class="'+esc(p[0])+'" style="flex:'+p[2].toFixed(1)+'"></i>').join('')+'</div>'+parts.map(p=>'<div class="plan-row part"><span><i class="plan-swatch '+esc(p[0])+'"></i>'+esc(p[1])+'</span><b>'+esc(planBtu(p[2]))+'</b></div>').join(''):'')+
  (c.learned?'':'<div class="plan-assume"><a class="plan-chip" href="#analytics">'+esc(ach)+'</a>'+(ceilR?'<a class="plan-chip" href="#analytics">'+esc(ceilR)+'</a>':'')+'</div>')+'</section>';
 return head+load+planEmitters(r,M)+planCoverSec(r)+(renovation&&r.room.heated!==false?planMoveHere(r,M):'')}
function planEmitters(r,M){const c=r.c,Tin=hEnv().design.indoor_f,tr=roomById(r.id,installedPhase()),em=tr?.zone?zoneEmitter(tr.zone):null,editing=!!em&&emitterDraft?.emitter===em.id&&emitterDraft.room===r.id;
 const canEdit=!!em&&(M.phase===installedPhase()||r.room.emitters==='zone');let body='';
 if(editing&&emitterDraft.radiant){const p=emitterRadiant(em);body='<div class="plan-emit"><div class="plan-emit-head"><b>'+esc(p.label)+'</b></div><div class="rating-form">'+[['cover_r','Cover R',p.cover_r],['coverage','Heated share',p.coverage],['max_floor_f','Surface limit, °F',p.max_floor_f]].map(([f,l,v])=>'<label class="house-field"><span>'+esc(l)+'</span><input type="number" step="any" min="0" data-radiant="'+esc(f)+'" value="'+esc(v)+'"></label>').join('')+'</div></div>'}
 else if(editing){body=emitterDraft.units.map((u,i)=>{const key=em.id+'#'+(u.id||i),away=M.phase!==installedPhase()&&renoMoves[key]&&renoMoves[key]!==r.id?roomById(renoMoves[key],M.phase):null;
   return '<div class="plan-emit editing"><div class="plan-emit-head"><b>Radiator '+(i+1)+'</b>'+(away?'<small class="plan-whatif">'+esc(roomName(away))+' · What-if</small>':'')+'<span class="plan-emit-tools"><button class="icon-btn" data-action="unit-place:'+i+'" title="Place" aria-label="Place radiator '+(i+1)+' on the plan">'+icon('fit')+'</button><button class="icon-btn" data-action="unit-remove:'+i+'" title="Remove" aria-label="Remove radiator '+(i+1)+'">'+icon('close')+'</button></span></div>'+ratingForm(u,i)+'</div>'}).join('')+
   '<button class="btn plan-add'+(placing===true?' active':'')+'" data-action="unit-add">'+icon('plus')+(placing===true?'Placing':'Add radiator')+'</button>'}
 else if(c.radiant){const p=c.radiant.p;body='<div class="plan-emit"><div class="plan-emit-head"><b>'+esc(p.label)+'</b>'+(c.radiant.planned?'<small class="quiet">Planned</small>':'')+'</div>'+planRow('Heated area',esc(fmt(c.area*p.coverage,0))+' ft²')+planRow('Output',esc(planBtu(c.have))+' <small>Btu/h</small>')+(c.floorF!=null?planRow('Floor surface',esc(fmt(c.floorF,0))+'° <small>limit '+esc(fmt(p.max_floor_f,0))+'°</small>'):'')+'</div>'}
 else body=c.rads.map((x,i)=>{const size=planSize(x.unit.rating),out=c.outs[i],old=oldRuleOutput(x.unit.rating,c.mean,Tin),from=x.moved?(x.home?roomName(x.home):zone(x.zone.id)?.name||''):'';
   return '<div class="plan-emit'+(x.moved?' moved':'')+'"><div class="plan-emit-head"><b>Radiator '+(esc(x.index+1))+'</b>'+(x.moved?'<small class="plan-whatif">'+esc(from)+' · What-if</small><button class="icon-btn" data-action="plan-unmove" data-key="'+esc(x.key)+'" title="Return" aria-label="Return radiator to '+esc(from)+'">'+icon('close')+'</button>':'<small class="quiet">'+esc(kindLabel(SIDE_NAME[x.unit.wall]||''))+' wall</small>')+'</div>'+
    planRow(size?esc(size):'–',out==null?'–':esc(planBtu(out))+' <small>Btu/h</small>')+(old!=null?planRow('Old rule',esc(planBtu(old)),'old'):'')+'</div>'}).join('')||'<div class="plan-empty">None</div>';
 const token=editing&&mode==='local'&&live?.backend==='timescaledb'?'<label class="house-field"><span>Local admin token</span><input type="password" id="roomToken" autocomplete="off"></label>':'';
 const tools=editing?'<div class="plan-actions">'+token+'<button class="btn" data-action="emit-cancel">Discard</button><button class="btn primary" data-action="emit-save">'+icon('check')+'Save sizes</button></div>':canEdit&&!emitterDraft?'<div class="plan-actions"><button class="btn" data-action="emit-edit:'+esc(r.id)+'">'+icon('edit')+(emitterRadiant(em)?'Edit floor':'Edit sizes')+'</button></div>':'';
 return '<section class="plan-sec"><h3>'+(c.radiant||editing&&emitterDraft.radiant?'Floor':'Radiators')+'</h3>'+body+tools+'</section>'}
function planCoverSec(r){const x=planCover(r);if(!x)return '';const kind=x.table==='column'?'-column ':'-tube ';
 return '<section class="plan-sec"><h3>To cover it</h3><div class="plan-cover"><b>+'+esc(fmt(Math.ceil(x.edr),0))+' ft² EDR</b><span>≈ '+esc(x.count)+kind+esc(x.height)+'″ × '+esc(x.sections)+'</span></div></section>'}
function planMoveHere(r,M){const others=M.rooms.filter(o=>o.id!==r.id).flatMap(o=>o.c.rads.map(x=>({x,label:roomName(o.room)+' · '+(x.index+1)}))).concat(M.spare.map(x=>({x,label:'Spare · '+(zone(x.zone.id)?.name||x.zone.id)+' '+(x.index+1)})));
 const moves=Object.keys(renoMoves).length;
 return '<section class="plan-sec"><h3>Move a radiator here <small class="plan-whatif">What-if</small></h3>'+(others.length?'<label class="house-field"><select data-plan-move-here="'+esc(r.id)+'" aria-label="Move a radiator here"><option value="">Radiator</option>'+others.map(o=>'<option value="'+esc(o.x.key)+'">'+esc(o.label)+'</option>').join('')+'</select></label>':'<div class="plan-empty">None</div>')+
  (moves?'<div class="plan-actions"><button class="btn" data-action="house-moves-reset">Reset moves <small>'+moves+'</small></button></div>':'')+'</section>'}
// Nothing selected: the house, as each room's share of the design load. A planned house adds its spare radiators and the What-if moves.
function planHousePanel(M){const reno=M.phase!==installedPhase(),moves=Object.keys(renoMoves).length;
 const spare=reno&&M.spare.length?'<section class="plan-sec"><h3>Spare <small class="plan-whatif">What-if</small></h3>'+M.spare.map(x=>'<label class="house-field"><span>'+esc(zone(x.zone.id)?.name||x.zone.id)+' · '+(esc(x.index+1))+'</span><select data-move="'+esc(x.key)+'"><option value="">Not used</option>'+phaseRooms(M.phase).filter(r=>r.heated!==false).map(r=>'<option value="'+esc(r.id)+'">'+esc(roomName(r))+'</option>').join('')+'</select></label>').join('')+'</section>':'';
 const reset=reno&&moves?'<section class="plan-sec"><div class="plan-actions"><button class="btn" data-action="house-moves-reset">Reset moves <small>'+moves+'</small></button></div></section>':'';
 return '<div class="plan-panel-head"><div><h2>House</h2></div></div>'+planLoads(M)+spare+reset}
function planLoads(M){const rooms=M.heated.filter(r=>r.c.need>0).sort((a,b)=>b.c.need-a.c.need);if(!rooms.length)return '';
 return '<section class="plan-sec"><h3>Rooms</h3><div class="plan-load"><b>'+esc(planBtu(rooms.reduce((sum,r)=>sum+r.c.need,0)))+'</b><small>Btu/h</small></div>'+
  rooms.map(r=>'<button class="plan-row" data-plan-room="'+esc(r.id)+'"><span>'+esc(roomName(r.room))+'</span><b>'+esc(planBtu(r.c.need))+'</b></button>').join('')+'</section>'}

// ---- page ----
function planSelect(id){roomSel=id||null;planPanelScroll=0;if(selected?.startsWith('el:'))selected=null;render()}
function planNotReady(){return '<section class="plan-mode plan-wait"><div class="plan-main"><div class="plan-bar"><h1>Coldest day</h1><span class="plan-loading">'+houseStatus()+'</span></div></div></section>'}
VIEWS.plan={snapshots:['house','envelope'],
 render(){if(!needHouse())return planNotReady();const M=planLast=planModel();
  setRoute(roomSel&&M.rooms.some(r=>r.id===roomSel)?roomSel:'');
  const sel=roomSel&&M.rooms.find(r=>r.id===roomSel),panel=sel?planRoomPanel(sel,M):planHousePanel(M);
  const main=planStage(M);
  return '<section class="plan-mode"><div class="plan-main">'+planBar(M)+main+'<div class="plan-hover" hidden></div></div><aside class="plan-panel" aria-label="Selection">'+panel+'</aside></section>'},
 after(){$('.app')?.classList.remove('inspecting');const p=$('.plan-panel');if(p){p.scrollTop=planPanelScroll;p.addEventListener('scroll',()=>{planPanelScroll=p.scrollTop},{passive:true})}
},
 route(rest){const id=String(rest||'').split('/').pop();if(id)roomSel=id},
 drawer(over,app){over.innerHTML='';app?.classList.remove('inspecting')},
 click(e){const t=e.target;if(placing&&emitterDraft&&t.closest?.('svg.fp'))return false;
  const room=t.closest?.('[data-plan-room]')||t.closest?.('.plan-stage [data-room]');
  if(room){planSelect(room.dataset.planRoom||room.dataset.room);return true}
  if(t.closest?.('.plan-stage')&&!t.closest('button,input,select,a,label')){if(roomSel)planSelect(null);return true}
  return false},
 actions:{
  'plan-close'(){planSelect(null)},
  'plan-unmove'(v,e,b){setMove(b.dataset.key,'');render()}},
 change(e){const t=e.target;
  if(t.dataset?.planMoveHere!==undefined){const key=t.value,to=t.dataset.planMoveHere;if(key){const x=radiatorsByRoom(planPhase());const home=[...Object.values(x.out).flat(),...x.spare].find(y=>y.key===key)?.home;setMove(key,home?.id===to?'':to)}render();return true}
  return false},
 keydown(e){const t=e.target;
  if(e.key==='Escape'&&!placing&&!emitterDraft&&!modalOpen){if(roomSel){planSelect(null);return true}return false}
  if((e.key==='Enter'||e.key===' ')&&t.matches?.('tr[data-plan-room]')){e.preventDefault();planSelect(t.dataset.planRoom);return true}
  return false},
 hover(e,entering){const card=$('.plan-hover');if(!card||!planLast)return;const el=e.target.closest?.('.plan-stage [data-room]');
  if(!entering){if(el&&!el.contains(e.relatedTarget))card.hidden=true;return}if(!el)return;const r=planLast.rooms.find(x=>x.id===(el.dataset.room||el.dataset.planRoom));if(!r){card.hidden=true;return}
  card.innerHTML=planCard(r);card.hidden=false;const host=card.parentElement.getBoundingClientRect(),b=el.getBoundingClientRect(),cw=card.offsetWidth,ch=card.offsetHeight;
  let x=b.right-host.left+PLAN_UI.gapPx;if(x+cw>host.width)x=b.left-host.left-cw-PLAN_UI.gapPx;card.style.left=Math.max(0,x)+'px';const sy=card.parentElement.scrollTop;card.style.top=(sy+Math.max(0,Math.min(host.height-ch,b.top-host.top+b.height/2-ch/2)))+'px'}};

