// Cloudflare Worker "email-aliases-oauth" (isethi.workers.dev): serves Fastmail's OAuth
// Client ID Metadata Document as application/json. Deployed via the Cloudflare API, no wrangler.
const DOC = JSON.stringify({
  client_id: 'https://email-aliases-oauth.isethi.workers.dev/fastmail-client.json',
  client_name: 'Email Aliases',
  client_uri: 'https://email-aliases-oauth.isethi.workers.dev/',
  redirect_uris: ['http://localhost/email-aliases/fastmail'],
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  application_type: 'native',
  scope: 'urn:ietf:params:jmap:core https://www.fastmail.com/dev/maskedemail offline_access',
  token_endpoint_auth_method: 'none',
});

export default {
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/fastmail-client.json') {
      return new Response(DOC, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
      });
    }
    if (pathname === '/') return new Response('Email Aliases browser extension: OAuth client metadata.');
    return new Response('Not found', { status: 404 });
  },
};
