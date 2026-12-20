import { refresh, type RefreshRequest } from '@/lib/refresh';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message: RefreshRequest, _sender, sendResponse) => {
    if (message?.type !== 'aliases:refresh') return;
    refresh(message).then(sendResponse);
    return true;
  });
});
