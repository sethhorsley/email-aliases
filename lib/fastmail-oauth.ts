import { storage } from 'wxt/utils/storage';
import { FASTMAIL_API, fastmailAuth, type FastmailAuth } from './fastmail';

const SCOPE = 'urn:ietf:params:jmap:core https://www.fastmail.com/dev/maskedemail';

// Dynamically registered client, tied to this browser's identity redirect URL.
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

async function getClientId(redirectUri: string) {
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

/** Interactive login. Must run in the background: the popup closes when the auth window opens. */
export async function connectFastmailOAuth() {
  const redirectUri = browser.identity.getRedirectURL();
  const clientId = await getClientId(redirectUri);
  const verifier = randomString();
  const state = randomString();

  const authUrl = new URL(`${FASTMAIL_API}/oauth/authorize`);
  authUrl.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPE,
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: 'S256',
  }).toString();

  const result = await browser.identity.launchWebAuthFlow({ url: authUrl.href, interactive: true });
  const params = new URL(result!).searchParams;
  if (params.get('error')) throw new Error(`Fastmail: ${params.get('error_description') ?? params.get('error')}`);
  if (params.get('state') !== state) throw new Error('OAuth state mismatch');

  await fastmailAuth.setValue(
    await tokenRequest({
      grant_type: 'authorization_code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code: params.get('code')!,
      code_verifier: verifier,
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
