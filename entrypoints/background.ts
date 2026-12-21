import { clearStaleStatuses, refresh, type RefreshRequest } from '@/lib/refresh';

export default defineBackground({
  persistent: { safari: false }, // iOS doesn't allow persistent background pages
  main() {
    clearStaleStatuses();
    browser.runtime.onMessage.addListener((message: RefreshRequest, _sender, sendResponse) => {
      if (message?.type !== 'aliases:refresh') return;
      refresh(message).then(sendResponse);
      return true;
    });
  },
});
