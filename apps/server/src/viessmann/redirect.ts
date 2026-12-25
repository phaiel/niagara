/** The code in the address Viessmann sent the browser back to, once it is shown to answer this sign-in. */
export function codeFrom(address: string, redirect: string, state: string): string {
  const [back, expected] = [new URL(address), new URL(redirect)];
  if (back.origin !== expected.origin || back.pathname !== expected.pathname)
    throw new Error('That is not the redirect address');
  if (back.searchParams.get('state') !== state) throw new Error('That is from another sign-in');
  const code = back.searchParams.get('code');
  if (!code) throw new Error('The address has no code');
  return code;
}
