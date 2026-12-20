import { finishFastmailOAuth, oauthError, REDIRECT_URI, startFastmailOAuth } from '@/lib/fastmail-oauth';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message !== 'fastmail:oauth') return;
    startFastmailOAuth().then(
      () => sendResponse({ ok: true }),
      (e: Error) => sendResponse({ error: e.message }),
    );
    return true;
  });

  // Needs the http://localhost/* host permission to see the URL.
  browser.tabs.onUpdated.addListener((tabId, { url }) => {
    if (!url?.startsWith(REDIRECT_URI)) return;
    browser.tabs.remove(tabId);
    finishFastmailOAuth(url).catch((e: Error) => oauthError.setValue(e.message));
  });
});
