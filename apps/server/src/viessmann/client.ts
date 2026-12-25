import { z } from 'zod';
import type { TokenSource } from './tokens.ts';

// Read-only: this client can only GET.

const BASE = 'https://api.viessmann-climatesolutions.com/iot/v2';
const TIMEOUT_MS = 25_000;
const UNAUTHORIZED = 401;
const TOO_MANY = 429;
const MIN_BACKOFF_SECONDS = 900;

export const Feature = z.object({
  feature: z.string(),
  isEnabled: z.boolean().default(true),
  isReady: z.boolean().default(true),
  properties: z.record(
    z.string(),
    z.object({ value: z.unknown().optional(), unit: z.string().optional() }),
  ),
});
export type Feature = z.infer<typeof Feature>;
const listOf = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item) });

/** Viessmann asked for a pause. */
export class RateLimited extends Error {
  readonly retrySeconds: number;
  constructor(retrySeconds: number) {
    super('Too many requests');
    this.retrySeconds = retrySeconds;
  }
}

type Ids = {
  installation?: string | undefined;
  gateway?: string | undefined;
  device?: string | undefined;
};

const Installation = z.object({ id: z.coerce.string() });
const Gateway = z.object({ serial: z.string() });
const Device = z.object({ id: z.string(), deviceType: z.string() });

function only<T>(items: T[], what: string): T {
  const [item] = items;
  if (item === undefined || items.length > 1)
    throw new Error(`Found ${items.length} ${what}s; name one in the environment`);
  return item;
}

export function viessmannClient(token: TokenSource, ids: Ids) {
  const get = async <T extends z.ZodType>(
    path: string,
    shape: T,
    retry = true,
  ): Promise<z.infer<T>> => {
    const response = await fetch(BASE + path, {
      headers: { authorization: `Bearer ${await token({ refused: !retry })}` },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === UNAUTHORIZED && retry) return get(path, shape, false);
    if (response.status === TOO_MANY)
      throw new RateLimited(
        Math.max(MIN_BACKOFF_SECONDS, Number(response.headers.get('retry-after')) || 0),
      );
    if (!response.ok) throw new Error(`Viessmann answered ${response.status}`);
    return shape.parse(await response.json());
  };

  const discover = async (): Promise<string> => {
    const root = '/equipment/installations';
    const installation =
      ids.installation ?? only((await get(root, listOf(Installation))).data, 'installation').id;
    const gateways = `${root}/${installation}/gateways`;
    const gateway =
      ids.gateway ?? only((await get(gateways, listOf(Gateway))).data, 'gateway').serial;
    const heating = async () =>
      (await get(`${gateways}/${gateway}/devices`, listOf(Device))).data.filter(
        (d) => d.deviceType === 'heating',
      );
    const device = ids.device ?? only(await heating(), 'heating device').id;
    return `/features/installations/${installation}/gateways/${gateway}/devices/${device}/features`;
  };

  let path: string | undefined;
  return {
    /** Everything the boiler reports, in one request. */
    async features(): Promise<Feature[]> {
      path ??= await discover();
      return (await get(path, listOf(Feature))).data.filter((f) => f.isEnabled && f.isReady);
    },
  };
}
export type ViessmannClient = ReturnType<typeof viessmannClient>;
