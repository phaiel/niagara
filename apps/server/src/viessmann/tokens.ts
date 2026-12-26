import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';

const TOKEN_URL = 'https://iam.viessmann-climatesolutions.com/idp/v3/token';
const TIMEOUT_MS = 20_000;
/** Refresh this long before a token runs out. */
const MARGIN_MS = 60_000;
const OWNER_ONLY = 0o600;
const MS = 1000;

const Answer = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});
const Saved = z.object({
  accessToken: z.string(),
  refreshToken: z.string().nullable(),
  expiresAt: z.number(),
});
type Saved = z.infer<typeof Saved>;

/** Trades a sign-in code or a refresh token for new tokens. */
export async function exchange(params: Record<string, string>): Promise<Saved> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams(params),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Sign-in refused (${response.status})`);
  const answer = Answer.parse(await response.json());
  return {
    accessToken: answer.access_token,
    refreshToken: answer.refresh_token ?? params.refresh_token ?? null,
    expiresAt: Date.now() + answer.expires_in * MS,
  };
}

/** Written to one side and moved into place, so a crash never leaves half a file. */
export async function saveTokens(file: string, tokens: Saved): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const draft = `${file}.new`;
  await writeFile(draft, JSON.stringify(tokens), { mode: OWNER_ONLY });
  await rename(draft, file);
}

/** Gives a working access token, refreshing and saving it when it is about to run out or has been refused. */
export type TokenSource = (options?: { refused: boolean }) => Promise<string>;

export const tokenSource =
  (file: string, clientId: string): TokenSource =>
  async ({ refused } = { refused: false }) => {
    const saved = Saved.parse(
      JSON.parse(
        await readFile(file, 'utf8').catch(() => {
          throw new Error('Not signed in');
        }),
      ),
    );
    if (!refused && saved.expiresAt - MARGIN_MS > Date.now()) return saved.accessToken;
    if (!saved.refreshToken) throw new Error('Sign-in has run out');
    const next = await exchange({
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: saved.refreshToken,
    });
    await saveTokens(file, next);
    return next.accessToken;
  };
