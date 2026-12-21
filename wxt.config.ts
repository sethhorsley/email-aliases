import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'Email Aliases',
    permissions: ['storage', 'activeTab'],
    host_permissions: ['https://api.fastmail.com/*', 'https://app.simplelogin.io/*'],
  },
});
