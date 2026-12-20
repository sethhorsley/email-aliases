import { connectFastmailOAuth } from '@/lib/fastmail-oauth';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message !== 'fastmail:oauth') return;
    connectFastmailOAuth().then(
      () => sendResponse({ ok: true }),
      (e: Error) => sendResponse({ error: e.message }),
    );
    return true;
  });
});
