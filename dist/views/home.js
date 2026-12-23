'use strict';
// Home: Now mode, Level 1 of the app. Owner: the Home work. Spec: docs/design-reasoning.md, "Now mode: the components".
// Placeholder so routing works before the real view lands.
VIEWS.home={usesHouse:true,render(){if(!needHouse())return '<section class="home"><h1>Home</h1></section>';
 return '<section class="home">'+FloorPlan.svg(installedPhase(),{tile:r=>{const n=roomNow(zone(r.zone));return {fill:'none',value:n.T==null?'':fmt(n.T,1)+'°',label:n.setpoint==null?'':'Set '+fmt(n.setpoint,0)+'°'}}})+'</section>'}};
