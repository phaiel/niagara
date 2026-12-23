'use strict';
// FloorPlan: the one map component that Home and Plan both draw on. Owner: the Home work.
// This first version wraps planSVG from app.js; the real component replaces the body but keeps this contract.
//
// FloorPlan.svg(phase, opts) → SVG string of both floors, street at the bottom
//   phase: 'current' | 'renovated'
//   opts.tile(room) → {
//     fill:  'none' | 'below1' | 'below2' | 'above1' | 'above2' | 'hatch'   (offset from target; 'hatch' = no reading)
//     value: string   the large number, e.g. '68.4°' (Home) or '65°' (Plan)
//     label: string   one state label, e.g. 'Heating to 69°', 'Set 69°', 'No heat', 'No size'
//     mark:  string?  the offset as a number when off target, e.g. '−1.8°'
//     fault: boolean? red outline plus fault icon
//     glyph: 'heat' | null   heat flowing (valve proven open)
//     title: string?  accessible name
//   }
//   opts.radiators: 'cold' | (room → 'hot' | 'cold')   radiator symbols; moved radiators (renovation) are drawn dashed
//   opts.selectedId: room id or null   accent outline
//   opts.dashed: boolean               Plan mode draws its frame dashed
// Every room shape and radiator carries data-room="<id>"; views read it in their click and hover hooks.
// FloorPlan.rooms(phase) → the rooms on the plan, in drawing order.
const FloorPlan=(()=>{
 const FILL={none:'#f4f6f8',below1:'#dbe8f6',below2:'#b5cfee',above1:'#f8e3d3',above2:'#f0c4a4',hatch:'#eef1f3'};
 function svg(phase,o={}){const tile=o.tile||(()=>({fill:'none',value:'',label:''}));
  const s=planSVG(phase,{fill:r=>FILL[tile(r).fill]||FILL.none,stroke:r=>tile(r).fault?'#d64545':o.selectedId===r.id?'#2f7ae5':'',
   label:r=>{const t=tile(r);return {title:t.title||roomName(r),value:t.value?esc(t.value):'',sub:[t.mark,t.label].filter(Boolean).join(' · ')}},emitters:o.radiators||'cold'});
  return s.replace(/data-select="room:/g,'data-room="')}
 return {svg,rooms:phase=>phaseRooms(phase)}})();
