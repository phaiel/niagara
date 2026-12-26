import { parentPort, workerData } from 'node:worker_threads';
import { houses } from '@niagara/house';
import { tune } from '@niagara/twin';
import type { Job } from './apart.ts';

const { houseId, recording, current } = workerData as Job;
const house = houses().find((h) => h.id === houseId);
if (!house) throw new Error(`No house called ${houseId}`);
parentPort?.postMessage(tune(house, recording, current));
