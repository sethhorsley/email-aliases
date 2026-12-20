import { storage } from 'wxt/utils/storage';
import { FASTMAIL_API, fastmailAuth, type FastmailAuth } from './fastmail';

const SCOPE = 'urn:ietf:params:jmap:core https://www.fastmail.com/dev/maskedemail';

// Fastmail only accepts loopback or private-use-scheme redirects for unregistered native clients,
// so identity.launchWebAuthFlow (chromiumapp.org) is out. Nothing listens here: the background
// watches tab URLs and grabs the code when the auth tab lands on this address.
export const REDIRECT_URI = 'http://127.0.0.1/email-aliases/fastmail';

// Survives the service worker being stopped while the user is logging in.
const pending = storage.defineItem<{ verifier: string; state: string; clientId: string } | null>(
  'session:fastmailOAuthPending',
  { fallback: null },
);

export const oauthError = storage.defineItem<string | null>('session:fastmailOAuthError', {
  fallback: null,
});

const registeredClient = storage.defineItem<{ clientId: string; redirectUri: string } | null>(
  'local:fastmailClient',
  { fallback: null },
);

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const randomString = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function pkceChallenge(verifier: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

// Client ID Metadata Document: an https URL serving oauth/fastmail-client.json. Fastmail fetches it
// instead of us calling /oauth/register, which is rate-limited per IP.
const METADATA_CLIENT_ID: string | undefined = import.meta.env.WXT_FASTMAIL_CLIENT_ID;

async function getClientId(redirectUri: string) {
  if (METADATA_CLIENT_ID) return METADATA_CLIENT_ID;
  const cached = await registeredClient.getValue();
  if (cached?.redirectUri === redirectUri) return cached.clientId;

  const res = await fetch(`${FASTMAIL_API}/oauth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Email Aliases',
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  });
  if (!res.ok) throw new Error(`Fastmail client registration failed (${res.status}): ${await res.text()}`);
  const { client_id } = await res.json();
  await registeredClient.setValue({ clientId: client_id, redirectUri });
  return client_id as string;
}

async function tokenRequest(params: Record<string, string>): Promise<FastmailAuth & { kind: 'oauth' }> {
  const res = await fetch(`${FASTMAIL_API}/oauth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new Error(`Fastmail token request failed (${res.status}): ${await res.text()}`);
  const t = await res.json();
  return {
    kind: 'oauth',
    clientId: params.client_id!,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + t.expires_in * 1000,
  };
}

/** Opens Fastmail's consent page in a tab; finishFastmailOAuth completes it. */
export async function startFastmailOAuth() {
  await oauthError.setValue(null);
  const clientId = await getClientId(REDIRECT_URI);
  const verifier = randomString();
  const state = randomString();
  await pending.setValue({ verifier, state, clientId });

  const authUrl = new URL(`${FASTMAIL_API}/oauth/authorize`);
  authUrl.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: 'S256',
  }).toString();
  await browser.tabs.create({ url: authUrl.href });
}

export async function finishFastmailOAuth(redirectedTo: string) {
  const flow = await pending.getValue();
  await pending.setValue(null);
  const params = new URL(redirectedTo).searchParams;
  if (params.get('error')) throw new Error(`Fastmail: ${params.get('error_description') ?? params.get('error')}`);
  if (!flow || params.get('state') !== flow.state) throw new Error('OAuth state mismatch, try again');

  await fastmailAuth.setValue(
    await tokenRequest({
      grant_type: 'authorization_code',
      client_id: flow.clientId,
      redirect_uri: REDIRECT_URI,
      code: params.get('code')!,
      code_verifier: flow.verifier,
    }),
  );
}

// ponytail: in-flight dedupe is per-context only; fine while only the popup calls the API.
// Fastmail revokes the grant if a rotated refresh token is reused, so move refresh to the
// background if another context starts making API calls.
let refreshing: Promise<string> | undefined;

export async function getFastmailToken(): Promise<string> {
  const auth = await fastmailAuth.getValue();
  if (!auth) throw new Error('Not connected to Fastmail');
  if (auth.kind === 'token') return auth.token;
  if (auth.expiresAt > Date.now() + 60_000) return auth.accessToken;

  return (refreshing ??= tokenRequest({
    grant_type: 'refresh_token',
    client_id: auth.clientId,
    refresh_token: auth.refreshToken,
  })
    .then(async (next) => {
      await fastmailAuth.setValue(next);
      return next.accessToken;
    })
    .finally(() => (refreshing = undefined)));
}
