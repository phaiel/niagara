// Signs in to Viessmann once, by hand: npm run authorize -w @niagara/server
import { createHash, randomBytes } from 'node:crypto';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { readEnvironment } from '../environment.ts';
import { codeFrom } from './redirect.ts';
import { exchange, saveTokens } from './tokens.ts';

const AUTHORIZE_URL = 'https://iam.viessmann-climatesolutions.com/idp/v3/authorize';
const SECRET_BYTES = 48;

const secret = () => randomBytes(SECRET_BYTES).toString('base64url');

async function authorize() {
  const env = readEnvironment();
  if (!env.VIESSMANN_CLIENT_ID) throw new Error('Set VIESSMANN_CLIENT_ID');
  const [verifier, state] = [secret(), secret()];
  const request = new URLSearchParams({
    client_id: env.VIESSMANN_CLIENT_ID,
    redirect_uri: env.VIESSMANN_REDIRECT_URI,
    response_type: 'code',
    scope: 'IoT openid offline_access',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state,
  });
  const terminal = createInterface({ input: stdin, output: stdout });
  stdout.write(`Sign in here:\n${AUTHORIZE_URL}?${request}\n\n`);
  const address = await terminal.question('Then paste the address you land on: ');
  terminal.close();
  const tokens = await exchange({
    grant_type: 'authorization_code',
    client_id: env.VIESSMANN_CLIENT_ID,
    redirect_uri: env.VIESSMANN_REDIRECT_URI,
    code: codeFrom(address.trim(), env.VIESSMANN_REDIRECT_URI, state),
    code_verifier: verifier,
  });
  await saveTokens(env.VIESSMANN_TOKEN_FILE, tokens);
  stdout.write('Signed in.\n');
}

await authorize();
