import { parseValue, type Reading, type Signal } from '@niagara/telemetry';
import { z } from 'zod';

const Message = z.object({ value: z.unknown(), ts: z.iso.datetime().optional() });

function decode(payload: string): z.infer<typeof Message> {
  try {
    const message = Message.safeParse(JSON.parse(payload));
    if (message.success) return message.data;
  } catch {
    // A bare word such as ON is not JSON, and is a value all the same.
  }
  return { value: payload };
}

/**
 * A message as a reading. A retained message without its own time could be from any day, so it is dropped.
 */
export function readingFrom(
  signal: Signal,
  message: { payload: string; retained: boolean },
  now: Date,
): Reading | null {
  const { value: raw, ts } = decode(message.payload);
  if (message.retained && !ts) return null;
  const value = parseValue(signal.unit, raw);
  return {
    signal: signal.id,
    at: ts ?? now.toISOString(),
    value,
    quality: value === null ? 'invalid' : 'good',
  };
}
