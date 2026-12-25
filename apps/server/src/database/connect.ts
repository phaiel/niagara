import postgres from 'postgres';

export type Database = postgres.Sql;

const CONNECT_TIMEOUT_SECONDS = 10;
const MAX_CONNECTIONS = 5;

export const connect = (url: string): Database =>
  postgres(url, {
    connect_timeout: CONNECT_TIMEOUT_SECONDS,
    max: MAX_CONNECTIONS,
    onnotice: () => {
      // Postgres notes every "already exists, skipping"; none of it needs reading.
    },
  });
