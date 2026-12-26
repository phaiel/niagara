import { parentPort, workerData } from 'node:worker_threads';
import { houseCalled } from '@niagara/house';
import { tune } from '@niagara/twin';
import type { Job } from './apart.ts';

const { houseId, recording, current } = workerData as Job;
parentPort?.postMessage(tune(houseCalled(houseId), recording, current));
