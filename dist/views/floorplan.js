'use strict';
// FloorPlan: the one map component that Home and Plan both draw on. Owner: the Home work.
// It draws the architect's plan from the house snapshot (both floors, street at the bottom) and one label per room.
//
// FloorPlan.svg(phase, opts) → SVG string of both floors, street at the bottom
//   phase: 'current' | 'renovated'
//   opts.tile(room) → {
//     fill:  'none' | 'below1' | 'below2' | 'above1' | 'above2' | 'hatch' | 'blank'
//            (offset from target; 'hatch' = no reading; 'blank' = architecture only, for a room nothing heats)
//     value: string   the large number, e.g. '68.4°' (Home) or '65°' (Plan)
//     label: string   one state label, e.g. 'Heating to 69°', 'Set 69°', 'No heat', 'No size'
//     mark:  string?  the offset as a number when off target, e.g. '−1.8°'; drawn after the value, smaller
//     fault: boolean? red outline plus fault icon; the label turns red
//     outline: 'cool' | null   an outline only, in the cool colour (Plan: a heated room with no emitter, "No heat")
//     glyph: 'heat' | null   heat flowing (valve proven open)
//     title: string?  accessible name
//   }
//   opts.radiators: 'cold' | (room → 'hot' | 'cold')   radiator symbols; moved radiators (renovation) are drawn dashed
//   opts.selectedId: room id or null   accent outline
//   opts.dashed: boolean               Plan mode draws its frame dashed
//   opts.stack: boolean                floors one above the other (narrow screens); default side by side
//   opts.placing: boolean              crosshair cursor while a radiator is being placed
// FloorPlan draws itself: with opts.dashed, a dashed frame around each floor and unsized radiators (no rating) as dashed
// outlines; in every mode, moved radiators with a dashed edge. The selection outline is the app accent.
// FloorPlan.point(event) → {level, x, d} in plan feet (the PLAN geometry of app.js), for clicks that place a radiator;
// null when the event is not on a plan. It works for side-by-side and stacked floors.
// Every room shape and radiator carries data-room="<id>"; views read it in their click and hover hooks.
// Text is sized in screen pixels and never drawn below 11 px: the SVG carries --fp-u (plan units per screen pixel)
// and home.css sizes every label with it. FloorPlan.fit(root) measures the drawn plans, sets --fp-u and lays out each
// tile; it runs by itself whenever a render inserts a plan, and on resize. A tile too small for its lines shows the
// value only (or the name, when it has no value) and leaves the rest to the view's hover card.
// FloorPlan.rooms(phase) → the rooms on the plan, in drawing order.
const FloorPlan=(()=>{
 // Layout constants, in screen pixels unless named in feet. Font sizes live in home.css; PX mirrors them for fitting.
 const PX={name:12,value:20,mark:13,label:11.5,icon:15,gap:4,pad:5},LINE={name:15,value:22,sub:15},NOMINAL_PX_PER_FT=13,NARROW_PX=1100,EM={text:0.56,digits:0.6};
 const MARGIN_FT={top:2,bottom:1.8,stack:2.6},HATCH_FT=0.55,FILLS=['none','below1','below2','above1','above2','hatch','blank'];
 // Glyphs on a 24-unit grid: heat flowing (rising waves) and a reading's status (stale or fault).
 const GLYPH={heat:'<path d="M7 20c-2-2.5 2-4.5 0-8s2-5.5 0-8M12 20c-2-2.5 2-4.5 0-8s2-5.5 0-8M17 20c-2-2.5 2-4.5 0-8s2-5.5 0-8"/>',fault:icons.fault,warn:icons.warn};
 const est=(s,px,em=EM.text)=>String(s??'').length*em*px,STEP=PX.icon+PX.gap;
 // Vertical centre of each line, the line the icons sit on, and the icon offsets from that line's width.
 function layout(t,w){const rows=[['name',LINE.name],t.value?['value',LINE.value]:null,t.label?['sub',LINE.sub]:null].filter(Boolean),total=rows.reduce((a,r)=>a+r[1],0);let at=-total/2;const y={};
  for(const [k,h] of rows){y[k]=at+h/2;at+=h}const anchor=t.label?'sub':t.value?'value':'name',anchorC=t.value?'valueOnly':'name';
  return {y,lines:rows.length,dy:y[anchor],dx:i=>-w[anchor]/2-PX.gap-PX.icon/2-i*STEP,dxc:i=>-w[anchorC]/2-PX.gap-PX.icon/2-i*STEP,h:total}}
 function widths(t,name){const value=est(t.value,PX.value,EM.digits),mark=t.mark?PX.gap+est(t.mark,PX.mark,EM.digits):0;return {name:est(name,PX.name),value:value+mark,valueOnly:value,sub:est(t.label,PX.label)}}
 // Which layout a tile gets: '' (all lines), 'keep' (a fault keeps its label under the value, its icon beside the
 // value), 'compact' (the value and its icons only).
 function fitClass(t,w,lay,wpx,hpx){const ico=((t.fault?1:0)+(t.glyph?1:0))*STEP,sub=t.label?w.sub+ico:0;if(lay.lines<2||Math.max(w.name,sub,t.label?0:w.value+ico,w.value)<=wpx&&lay.h<=hpx)return '';
  return t.fault&&t.value&&t.label&&Math.max(w.valueOnly+ico,w.sub)<=wpx&&LINE.value+LINE.sub<=hpx?'keep':'compact'}
 // A name too wide for its room breaks at the space or hyphen nearest its middle.
 const twoLines=name=>{const cut=[...name.matchAll(/[\s-]/g)].map(m=>m.index).sort((a,b)=>Math.abs(a-name.length/2)-Math.abs(b-name.length/2))[0];if(cut==null)return esc(name);return '<tspan x="0" dy="-0.6em">'+esc(name.slice(0,cut+(name[cut]==='-'?1:0)))+'</tspan><tspan x="0" dy="1.2em">'+esc(name.slice(cut+1))+'</tspan>'};
 function labelGroup(r,t,box){const name=roomName(r),cx=(box[0]+box[2])/2,wft=box[2]-box[0],wpx=wft*NOMINAL_PX_PER_FT-2*PX.pad,hpx=box.h*NOMINAL_PX_PER_FT-2*PX.pad,w=widths(t,name),lay=layout(t,w);
  const fc=fitClass(t,w,lay,wpx,hpx),wrap=lay.lines===1&&w.name>wpx&&/[\s-]/.test(name.trim());
  const nameText=wrap?twoLines(name):esc(name);
  const icons=[t.glyph==='heat'?'heat':null,t.fault?t.level||'fault':null].filter(Boolean),ico=icons.map((k,i)=>'<g class="fp-ico fp-ico-'+esc(k)+'" style="--fp-dx:'+lay.dx(i).toFixed(1)+';--fp-dy:'+lay.dy.toFixed(1)+';--fp-dxc:'+lay.dxc(i).toFixed(1)+'"><g transform="translate(-12 -12)">'+GLYPH[k]+'</g></g>').join('');
  const yv=k=>' style="--fp-y:'+lay.y[k].toFixed(1)+'"';
  return '<g class="fp-label'+(fc?' fp-compact'+(fc==='keep'?' fp-keep':''):'')+(t.value?' fp-hasvalue':'')+(t.fault?' fp-faulted '+esc(t.level||'fault'):'')+'" style="--fp-shift:'+icons.length*STEP/2+'" transform="translate('+cx.toFixed(2)+' '+box.cy.toFixed(2)+')" data-name="'+esc(name)+'" data-w="'+wft.toFixed(2)+'" data-h="'+box.h.toFixed(2)+'" pointer-events="none">'+
   '<text class="fp-name"'+yv('name')+'>'+nameText+'</text>'+(t.value?'<text class="fp-value'+(t.label?'':' fp-anchor')+'"'+yv('value')+'>'+esc(t.value)+(t.mark?'<tspan class="fp-mark" dx="0.3em">'+esc(t.mark)+'</tspan>':'')+'</text>':'')+(t.label?'<text class="fp-sub fp-anchor"'+yv('sub')+'>'+esc(t.label)+'</text>':'')+ico+'</g>'}
 // No reading: a 45° hatch. Radiant floors: their tubing as level lines, warm while the valve is proven open.
 const defs=()=>{const h=HATCH_FT,p=RADIANT_PITCH_FT;return '<defs><pattern id="fp-hatch" width="'+h+'" height="'+h+'" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="fp-hatch-bg" width="'+h+'" height="'+h+'"/><line class="fp-hatch-line" x1="0" y1="0" x2="0" y2="'+h+'"/></pattern>'+
  ['','-hot'].map(k=>'<pattern id="fp-loop'+esc(k)+'" width="1" height="'+p+'" patternUnits="userSpaceOnUse"><line class="fp-loop-line'+(k?' fp-hot':'')+'" x1="0" x2="1" y1="'+p/2+'" y2="'+p/2+'"/></pattern>').join('')+'</defs>'};
 function svg(phase,o={}){const P=hHouse()?.phases[phase]?.plan;if(!P)return '';const tile=o.tile||(()=>({fill:'none',value:'',label:''})),rooms=phaseRooms(phase),by=radiatorsByRoom(phase),hot=r=>!!o.radiators&&o.radiators!=='cold'&&o.radiators(r)==='hot';
  const w=PLAN.width,H=PLAN.top-PLAN.bottom,stack=!!o.stack,tiles=Object.fromEntries(rooms.map(r=>[r.id,tile(r)||{}])),Y=d=>(PLAN.top-d).toFixed(2);
  const ring=r=>{let s='';for(let i=0;i<r.length;i+=2)s+=(i?'L':'M')+r[i]+' '+Y(r[i+1]);return s+'Z'},line=l=>{let s='';for(let i=0;i<l.length;i+=2)s+=(i?'L':'M')+l[i]+' '+Y(l[i+1]);return s};
  const rectPath=rects=>rects.map(normRect).map(([x0,d0,x1,d1])=>'M'+x0+' '+Y(d1)+'H'+x1+'V'+Y(d0)+'H'+x0+'Z').join('');
  const off=i=>stack?[0,i*(H+MARGIN_FT.top+MARGIN_FT.stack)]:[i*(w+PLAN.gap),0],clipId=r=>'fp-k-'+phase+'-'+r.id;
  const panel=(lv,i)=>{const L=P[lv],[ox,oy]=off(i),here=rooms.filter(r=>String(r.level)===lv);
   const fills=here.map(r=>{const t=tiles[r.id],f=FILLS.includes(t.fill)?t.fill:'none';return '<path class="fp-room fp-f-'+esc(f)+(o.selectedId===r.id?' fp-selected':'')+'" d="'+esc(rectPath(r.rects_ft))+'" data-room="'+esc(r.id)+'" tabindex="0" role="button" aria-label="'+esc(t.title||roomName(r))+'"/>'}).join('');
   const radiant=here.filter(r=>roomRadiant(r,phase)).map(r=>'<path class="fp-loops'+(hot(r)?' fp-hot':'')+'" d="'+esc(rectPath(r.rects_ft))+'"/>').join('');
   const rings=here.filter(r=>tiles[r.id].fault||tiles[r.id].outline==='cool'||o.selectedId===r.id).map(r=>{const id=esc(clipId(r)),d=rectPath(r.rects_ft);return '<clipPath id="'+id+'"><path d="'+esc(d)+'"/></clipPath>'+(tiles[r.id].outline==='cool'&&!tiles[r.id].fault?'<path class="fp-ring fp-ring-cool" clip-path="url(#'+id+')" d="'+esc(d)+'"/>':'')+(tiles[r.id].fault?'<path class="fp-ring fp-ring-fault" clip-path="url(#'+id+')" d="'+esc(d)+'"/>':'')+(o.selectedId===r.id?'<path class="fp-ring fp-ring-select" clip-path="url(#'+id+')" d="'+esc(d)+'"/>':'')}).join('');
   const rads=here.flatMap(r=>(by.out[r.id]||[]).map(x=>{const u=x.unit,len=u.length_ft||RADIATOR_FT.length,dep=RADIATOR_FT.depth,side=u.wall==='left'||u.wall==='right',rw=side?dep:len,rh=side?len:dep;
    return '<rect class="fp-rad'+(hot(r)?' fp-hot':'')+(x.moved?' fp-moved':'')+(u.rating?.type?'':' fp-unrated')+'" x="'+(u.x_ft-rw/2).toFixed(2)+'" y="'+(PLAN.top-u.d_ft-rh/2).toFixed(2)+'" width="'+esc(rw)+'" height="'+esc(rh)+'" rx="0.12" data-room="'+esc(r.id)+'"/>'})).join('');
   const labels=here.map(r=>{const b=[...r.rects_ft.map(normRect).reduce((a,c)=>(c[2]-c[0])*(c[3]-c[1])>(a[2]-a[0])*(a[3]-a[1])?c:a)],clear=RADIATOR_INSET_FT+RADIATOR_FT.depth;
    for(const x of by.out[r.id]||[]){const u=x.unit,along=u.wall==='left'||u.wall==='right'?u.d_ft>=b[1]&&u.d_ft<=b[3]:u.x_ft>=b[0]&&u.x_ft<=b[2];if(!along)continue;if(u.wall==='left')b[0]=Math.max(b[0],u.x_ft+clear/2);if(u.wall==='right')b[2]=Math.min(b[2],u.x_ft-clear/2);if(u.wall==='front')b[1]=Math.max(b[1],u.d_ft+clear/2);if(u.wall==='back')b[3]=Math.min(b[3],u.d_ft-clear/2)}
    return labelGroup(r,tiles[r.id],Object.assign(b,{cy:PLAN.top-(b[1]+b[3])/2,h:b[3]-b[1]}))}).join('');
   return '<g class="fp-floor" transform="translate('+esc(ox)+' '+esc(oy)+')">'+(o.dashed?'<rect class="fp-frame" x="'+PLAN.x0+'" y="'+(-MARGIN_FT.top/2)+'" width="'+w+'" height="'+(H+MARGIN_FT.top/2)+'"/>':'')+'<text class="fp-level" x="'+(PLAN.x0+w/2)+'" y="'+(-MARGIN_FT.top/2)+'">'+esc(FLOOR_NAMES[lv])+'</text>'+fills+radiant+
    '<path class="fp-stairs" d="'+esc(L.stairs.map(p=>p.map(ring).join('')).join(''))+'"/><path class="fp-fixture" d="'+esc(L.fixtures.map(line).join(''))+'"/><path class="fp-partition" d="'+esc(L.partitions.map(p=>p.map(ring).join('')).join(''))+'"/>'+
    '<path class="fp-drawn" d="'+esc(L.drawn_walls.map(line).join(''))+'"/><path class="fp-wall" d="'+esc(L.walls.map(p=>p.map(ring).join('')).join(''))+'"/><path class="fp-glass" d="'+esc(L.glass.map(line).join(''))+'"/>'+rings+rads+labels+
    (stack||i===1?'<text class="fp-street" x="'+(stack?PLAN.x0+w/2:PLAN.x0-PLAN.gap/2)+'" y="'+(H+MARGIN_FT.bottom/2)+'">Street</text>':'')+'</g>'};
  const W=stack?w:2*w+PLAN.gap,Hall=stack?2*H+MARGIN_FT.top*2+MARGIN_FT.stack+MARGIN_FT.bottom:H+MARGIN_FT.top+MARGIN_FT.bottom,deg=hHouse().facades.right.faces_deg,north=deg<45||deg>315;
  const arrow=north?'<g class="fp-north" transform="translate('+(PLAN.x0+W-1.4)+' '+(Hall-MARGIN_FT.top-MARGIN_FT.bottom/2)+')"><path d="M-1.4 0H0.6M-0.2 -0.5L0.7 0L-0.2 0.5"/><text x="-2.1">N</text></g>':'';
  return '<svg class="fp'+(o.dashed?' fp-dashed':'')+(stack?' fp-stack':'')+(o.placing?' fp-placing':'')+'" viewBox="'+PLAN.x0+' '+(-MARGIN_FT.top)+' '+W+' '+Hall+'" style="--fp-u:'+(1/NOMINAL_PX_PER_FT).toFixed(4)+'" role="group" aria-label="Floor plan">'+defs()+['1','2'].map(panel).join('')+arrow+'</svg>'}
 // Where on the plan an event falls, in plan feet: the same {level, x, d} as app.js planPoint() for planSVG.
 function point(ev){const el=ev?.target?.closest?.('svg.fp');if(!el?.createSVGPoint)return null;const p=el.createSVGPoint();p.x=ev.clientX;p.y=ev.clientY;const q=p.matrixTransform(el.getScreenCTM().inverse()),w=PLAN.width,H=PLAN.top-PLAN.bottom;
  if(el.classList.contains('fp-stack')){const oy=H+MARGIN_FT.top+MARGIN_FT.stack,level=q.y>=oy-(MARGIN_FT.top+MARGIN_FT.stack)/2?2:1;return {level,x:q.x,d:PLAN.top-(q.y-(level===2?oy:0))}}
  const level=q.x>=PLAN.x0+w+PLAN.gap/2?2:1;return {level,x:q.x-(level===2?w+PLAN.gap:0),d:PLAN.top-q.y}}
 // On a narrow window every page stacks its floors. The stylesheets' (max-width: 1100px) rules match this.
 const narrow=()=>typeof window!=='undefined'&&window.innerWidth<=NARROW_PX;
 // Sets --fp-u from the drawn size, then lays out each tile from measured text: all its lines when they fit, else the
 // value (or the name) only.
 function fit(root=typeof document!=='undefined'?document:null){if(!root?.querySelectorAll)return;
  for(const el of root.querySelectorAll('svg.fp')){const vb=el.viewBox?.baseVal,b=el.getBoundingClientRect?.();if(!vb?.width||!b?.width||!b.height)continue;const s=Math.min(b.width/vb.width,b.height/vb.height);el.style.setProperty('--fp-u',(1/s).toFixed(5));
   for(const g of el.querySelectorAll('g.fp-label')){const q=c=>g.querySelector(c),px=e=>e?e.getBBox().width*s:0;if(!q('.fp-value')&&!q('.fp-sub'))continue;g.classList.remove('fp-compact','fp-keep','fp-tight');const nm=q('.fp-name'),room=+g.dataset.w*s-2*PX.pad;if(nm)nm.textContent=g.dataset.name;
    const mark=px(q('.fp-mark')),w={name:px(q('.fp-name')),sub:px(q('.fp-sub')),value:px(q('.fp-value'))};w.valueOnly=w.value-mark;const t={value:!!q('.fp-value'),label:!!q('.fp-sub'),fault:!!q('.fp-ico-fault'),glyph:!!q('.fp-ico-heat')},lay=layout(t,w);
    g.querySelectorAll('.fp-ico').forEach((n,i)=>{n.style.setProperty('--fp-dx',lay.dx(i).toFixed(1));n.style.setProperty('--fp-dxc',lay.dxc(i).toFixed(1))});
    const fc=fitClass(t,w,lay,room,+g.dataset.h*s-2*PX.pad);if(fc)g.classList.add('fp-compact',...(fc==='keep'?['fp-keep']:[]));// The floor or radiator already shows the heat, so in a very narrow room the reading keeps the space.
    if(fc==='compact'&&t.glyph&&!t.fault&&w.valueOnly+STEP>room)g.classList.add('fp-tight');
    if(fc==='compact'&&!t.value&&nm&&w.name>room)nm.innerHTML=twoLines(g.dataset.name)}}}
 if(typeof window!=='undefined'&&typeof MutationObserver==='function'&&typeof document!=='undefined'){let queued=false,was=narrow();
  new MutationObserver(ms=>{if(ms.some(m=>[...m.addedNodes].some(n=>n.matches?.('svg.fp')||n.querySelector?.('svg.fp'))))fit()}).observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener('resize',()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;if(narrow()!==was){was=narrow();render()}else fit()})}})}
 return {svg,fit,point,narrow,rooms:phase=>phaseRooms(phase),FILLS,TEXT_PX:PX}})();
