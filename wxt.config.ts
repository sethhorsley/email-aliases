import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: ({ browser }) => ({
    name: 'Email Aliases',
    homepage_url: 'https://github.com/sethhorsley/email-aliases',
    // clipboardWrite: copying a new alias still works when the provider is slow to answer.
    permissions: ['storage', 'activeTab', 'clipboardWrite'],
    host_permissions: ['https://api.fastmail.com/*', 'https://app.simplelogin.io/*', 'https://api.forwardemail.net/*'],
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          // Permanent: Firefox treats a different ID as a different extension.
          id: 'email-aliases@sethhorsley',
          // First version that supports data_collection_permissions on both desktop (140) and Android (142).
          strict_min_version: '142.0',
          // Sent only to the user's own alias provider: the API key, and the current site when creating an alias.
          data_collection_permissions: { required: ['authenticationInfo', 'browsingActivity'] },
        },
      },
    }),
  }),
});
