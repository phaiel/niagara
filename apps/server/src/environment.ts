// The only place that reads the environment. A missing or malformed setting stops the program at the start.
import { z } from 'zod';

const MIN_POLL_SECONDS = 120; // Viessmann's daily request limit allows one every two minutes
const DEFAULT_PORT = 8080;

const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

const Environment = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  WEB_ROOT: z.string().default('apps/web/build'),
  VIESSMANN_CLIENT_ID: optional,
  VIESSMANN_REDIRECT_URI: z.string().default('http://localhost:4200'),
  VIESSMANN_POLL_SECONDS: z.coerce.number().min(MIN_POLL_SECONDS).default(MIN_POLL_SECONDS),
  VIESSMANN_TOKEN_FILE: z.string().default('credentials/viessmann-token.json'),
  VIESSMANN_INSTALLATION: optional,
  VIESSMANN_GATEWAY: optional,
  VIESSMANN_DEVICE: optional,
  /** Whose weather and sunlight to use. It is told where the house is, to about a kilometre. */
  WEATHER: z.preprocess((value) => value || undefined, z.enum(['open-meteo']).optional()),
  MQTT_URL: optional,
  MQTT_USERNAME: optional,
  MQTT_PASSWORD: optional,
});

export type Environment = z.infer<typeof Environment>;

export function readEnvironment(source = process.env): Environment {
  const result = Environment.safeParse(source);
  if (result.success) return result.data;
  const names = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Bad environment. ${names.join('; ')}`);
}

/** A TimescaleDB the storage tests may empty. They are skipped while nothing names one. */
export const testDatabaseUrl = process.env.TEST_DATABASE_URL;
