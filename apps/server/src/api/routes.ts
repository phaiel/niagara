import { createRoute } from '@hono/zod-openapi';
import {
  Cycles,
  CyclesQuery,
  Events,
  EventsQuery,
  History,
  HistoryQuery,
  Latest,
  Problem,
  Tuning,
} from '@niagara/telemetry';
import type { z } from 'zod';

// Every route reads. There is nothing to write: the house is described in code, and equipment is never commanded.

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const BAD_REQUEST = json(Problem, 'The request was not understood');

export const latestRoute = createRoute({
  method: 'get',
  path: '/api/latest',
  summary: 'The newest reading of every signal, and whether each source is answering',
  responses: { 200: json(Latest, 'Newest readings') },
});

export const historyRoute = createRoute({
  method: 'get',
  path: '/api/history',
  summary: 'Averages over equal stretches of time',
  request: { query: HistoryQuery },
  responses: { 200: json(History, 'One series per signal'), 400: BAD_REQUEST },
});

export const eventsRoute = createRoute({
  method: 'get',
  path: '/api/events',
  summary: 'The latest calls, valves and burner changes, newest first',
  request: { query: EventsQuery },
  responses: { 200: json(Events, 'Changes of on/off points'), 400: BAD_REQUEST },
});

export const cyclesRoute = createRoute({
  method: 'get',
  path: '/api/cycles',
  summary: 'Burns, oldest first',
  request: { query: CyclesQuery },
  responses: { 200: json(Cycles, 'Burns'), 400: BAD_REQUEST },
});

export const tuningRoute = createRoute({
  method: 'get',
  path: '/api/tuning',
  summary: 'What the readings have taught about the house, and how well its model does',
  responses: { 200: json(Tuning, 'The tuning in use and the latest trials') },
});
