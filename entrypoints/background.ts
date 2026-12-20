import { refreshAll } from '@/providers/refresh';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message !== 'aliases:refresh') return;
    refreshAll().then(sendResponse);
    return true;
  });
});
