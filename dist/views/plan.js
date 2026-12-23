'use strict';
// Plan: design-day mode. Owner: the Plan work. Spec: docs/design-reasoning.md, "Plan mode: the components".
// Placeholder so routing works before the real view lands.
VIEWS.plan={usesHouse:true,render(){if(!needHouse())return '<section class="plan-mode"><h1>Plan</h1></section>';
 return '<section class="plan-mode">'+FloorPlan.svg('renovated',{dashed:true})+'</section>'}};
