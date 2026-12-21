import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'Email Aliases',
    // clipboardWrite: copying a new alias still works when the provider is slow to answer.
    permissions: ['storage', 'activeTab', 'clipboardWrite'],
    host_permissions: ['https://api.fastmail.com/*', 'https://app.simplelogin.io/*', 'https://api.forwardemail.net/*'],
  },
});
