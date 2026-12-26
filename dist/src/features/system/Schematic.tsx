import type { Device } from '@niagara/house';
import { BOILER, circuitSignals, valveSignal } from '@niagara/telemetry';
import { useApp } from '../../data/app.tsx';
import type { Readings } from '../../data/readings.ts';
import { degrees, quantity } from '../../format.ts';
import { type Branch, type Lane, layOut, SIZE, X } from './layout.ts';
import styles from './system.module.css';

const PUMP_RADIUS = 16;
const BOX = { width: 72, height: 150 };
const TANK = { width: 36, height: 140 };
const FILTER = 22;
const LABEL_GAP = 16;

type Tone = 'supply' | 'return';
const Pipe = ({ d, tone, quiet = false }: { d: string; tone: Tone; quiet?: boolean }) => (
  <path className={`${styles.pipe} ${quiet ? styles.quiet : styles[tone]}`} d={d} />
);

function Label({ x, y, children }: { x: number; y: number; children: string }) {
  return (
    <text className={styles.label} x={x} y={y}>
      {children}
    </text>
  );
}
function Value({ x, y, children }: { x: number; y: number; children: string }) {
  return (
    <text className={styles.value} x={x} y={y}>
      {children}
    </text>
  );
}

/** One area's branch: its valve, its emitter, and the pipe between the headers. Warm while the valve is open. */
function BranchPipe({ branch, lane, open }: { branch: Branch; lane: Lane; open: boolean | null }) {
  const { x, area } = branch;
  const middle = (lane.supplyY + lane.returnY) / 2;
  const VALVE_Y = lane.supplyY + 36;
  const [half, tall] = [15, 11];
  return (
    <g>
      <Pipe tone="supply" quiet={!open} d={`M${x} ${lane.supplyY}V${middle}`} />
      <Pipe tone="return" quiet={!open} d={`M${x} ${middle}V${lane.returnY}`} />
      <path
        className={open ? styles.symbolOn : styles.symbol}
        d={`M${x - 8} ${VALVE_Y - 7}h16l-16 14h16z`}
      />
      <rect
        className={open ? styles.symbolOn : styles.symbol}
        x={x - half}
        y={middle - tall}
        width={2 * half}
        height={2 * tall}
        rx={area.emitters.some((e) => e.kind === 'floor') ? 0 : 3}
      />
      <foreignObject x={x - 42} y={lane.returnY + 6} width={84} height={44}>
        <div className={styles.areaName}>{area.name}</div>
      </foreignObject>
    </g>
  );
}

function LanePipes({ lane, end, readings }: { lane: Lane; end: number; readings: Readings }) {
  const { circuit, supplyY, returnY, branches } = lane;
  const ids = circuitSignals(circuit.id);
  return (
    <g>
      <Pipe tone="supply" d={`M${X.riser} ${supplyY}H${end}`} />
      <Pipe tone="return" d={`M${X.riser + 14} ${returnY}H${end}`} />
      <circle className={styles.symbol} cx={X.pump} cy={supplyY} r={PUMP_RADIUS} />
      <path className={styles.solid} d={`M${X.pump - 5} ${supplyY - 7}l12 7-12 7z`} />
      <Label x={X.pump} y={supplyY + PUMP_RADIUS + LABEL_GAP}>
        {circuit.pump.name}
      </Label>
      <rect
        className={styles.symbol}
        x={X.meter - 13}
        y={supplyY - 9}
        width={26}
        height={18}
        rx={3}
      />
      <Value x={X.meter} y={supplyY - LABEL_GAP}>
        {quantity(readings.value(ids.flow), 'gpm')}
      </Value>
      <Value x={X.header} y={supplyY - LABEL_GAP}>
        {degrees(readings.value(ids.supply))}
      </Value>
      <Value x={X.header - 30} y={returnY - LABEL_GAP / 2}>
        {degrees(readings.value(ids.return))}
      </Value>
      <text className={styles.lane} x={end} y={supplyY - LABEL_GAP}>
        {circuit.name}
      </text>
      {branches.map((branch) => (
        <BranchPipe
          key={branch.valve}
          branch={branch}
          lane={lane}
          open={readings.isOn(valveSignal(branch.valve))}
        />
      ))}
    </g>
  );
}

function Filters({ filters, y }: { filters: Device[]; y: number }) {
  return filters.map((filter, i) => {
    const x = X.filters + (filters.length - 1 - i) * 2 * FILTER;
    return (
      <rect
        key={filter.id}
        className={styles.symbol}
        x={x - FILTER / 2}
        y={y - FILTER / 2}
        width={FILTER}
        height={FILTER}
        rx={3}
      >
        <title>{filter.name}</title>
      </rect>
    );
  });
}

/** The water's way round: boiler, separator, then a lane of valves and emitters for each circuit. */
export function Schematic({ readings }: { readings: Readings }) {
  const { house } = useApp();
  const { lanes, height, headerEnd, primary } = layOut(house);
  const { boiler, separator, filters } = house.plant;
  const centre = (primary.supplyY + primary.returnY) / 2;
  const [first, last] = [lanes[0], lanes.at(-1)];
  return (
    <svg className={styles.schematic} viewBox={`0 0 ${SIZE.width} ${height}`}>
      <title>System schematic</title>
      <Pipe tone="supply" d={`M${X.boiler} ${primary.supplyY}H${X.riser}`} />
      <Pipe tone="return" d={`M${X.boiler} ${primary.returnY}H${X.riser + 14}`} />
      <Pipe tone="supply" d={`M${X.riser} ${first?.supplyY ?? 0}V${last?.supplyY ?? 0}`} />
      <Pipe tone="return" d={`M${X.riser + 14} ${first?.returnY ?? 0}V${last?.returnY ?? 0}`} />
      <rect
        className={styles.symbol}
        x={X.boiler - BOX.width / 2}
        y={centre - BOX.height / 2}
        width={BOX.width}
        height={BOX.height}
        rx={8}
      />
      <circle
        className={readings.isOn(BOILER.burning) ? styles.burning : styles.symbol}
        cx={X.boiler}
        cy={centre}
        r={6}
      />
      <Label x={X.boiler} y={centre + BOX.height / 2 + LABEL_GAP}>
        {boiler.name}
      </Label>
      <rect
        className={styles.symbol}
        x={X.separator - TANK.width / 2}
        y={centre - TANK.height / 2}
        width={TANK.width}
        height={TANK.height}
        rx={14}
      />
      <Label x={X.separator} y={centre + TANK.height / 2 + LABEL_GAP}>
        {separator.name}
      </Label>
      <Filters filters={filters} y={primary.returnY} />
      <Value x={(X.boiler + X.separator) / 2 + LABEL_GAP} y={primary.supplyY - LABEL_GAP / 2}>
        {degrees(readings.value(BOILER.supply))}
      </Value>
      <Value x={X.filters - FILTER - LABEL_GAP} y={primary.returnY - LABEL_GAP / 2}>
        {degrees(readings.value(BOILER.return))}
      </Value>
      {lanes.map((lane) => (
        <LanePipes key={lane.circuit.id} lane={lane} end={headerEnd} readings={readings} />
      ))}
    </svg>
  );
}
