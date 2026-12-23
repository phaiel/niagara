// Analytics snapshots: the house model, its envelope, the sun on it and the learned rooms. One loader for every view.
//
// Live mode asks the API first and falls back to the snapshots bundled with the app, so a static preview or a stopped
// collector still draws the house. Learned rooms never fall back: the bundled ones are simulated and belong to
// Simulation mode. Each kind loads on its own; a missing one leaves only the views that need it waiting.
const SIMULATED_SNAPSHOT = 'rooms';
let houseData = null;
let houseFor = null;
let houseLoading = false;

async function fetchSnapshot(url) {
  const response = await fetch(url, {cache: 'no-store'});
  if (!response.ok) throw Error('HTTP ' + response.status);
  return response.json();
}

async function snapshotGet(kind) {
  const live = mode === 'local' ? ['/api/analytics_snapshots/' + kind] : [];
  const bundled = kind !== SIMULATED_SNAPSHOT ? [`./analytics/${kind}.json`] : [];
  const simulated = kind === SIMULATED_SNAPSHOT && mode === 'demo' ? [`./analytics/${kind}.simulation.json`] : [];
  for (const url of [...live, ...bundled, ...simulated]) {
    const snapshot = await fetchSnapshot(url).catch(() => null);
    if (snapshot) return snapshot;
  }
  return null;
}

async function loadHouse() {
  if (houseLoading || houseFor === mode) return;
  houseLoading = true;
  const want = mode;
  const loaded = await Promise.all(CONTRACT.snapshots.map(async kind => [kind, await snapshotGet(kind)]));
  houseLoading = false;
  if (want === mode) {
    houseData = Object.fromEntries(loaded);
    houseFor = want;
    housePhase ||= houseData.house?.data.installed || 'current';
    houseChoice ||= houseData.envelope ? {...houseData.envelope.data.base} : null;
  }
  if (VIEWS[page]?.snapshots) render();
}

// True once every snapshot the current view names is here. Starts the load when the data mode has changed.
function needHouse() {
  if (houseFor !== mode) loadHouse();
  return Boolean(model && (VIEWS[page]?.snapshots || []).every(kind => houseData?.[kind]));
}

// What a view shows in place of its content until needHouse() is true.
const houseStatus = () => (houseLoading || houseFor !== mode ? 'Loading' : 'House model unavailable');
