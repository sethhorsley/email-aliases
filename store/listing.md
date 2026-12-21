# Store listing

Text for the Chrome Web Store, Firefox Add-ons and App Store forms. Not part of the extension.

## Name

Email Aliases

## Short description (up to 132 characters for Chrome)

Create and manage email aliases with Fastmail, SimpleLogin or Forward Email, all in one list.

## Description

Give every website its own email address, and keep your real one private.

Email Aliases creates and manages aliases with the provider you already use: Fastmail, SimpleLogin or Forward Email. Connect one, two or all three and see every alias in a single list.

• Open the popup and press Enter to create an alias for the site you're on. It's copied for you.
• Choose your domain and prefix, or let the provider pick a random address.
• Search and sort all your aliases, and copy one with a click.
• Turn an alias off when it starts getting spam, or delete it.
• Add a description so you remember what each one is for.

You need an account and an API key with at least one of these providers. Some features depend on your provider and plan: Forward Email needs a domain on a paid plan.

Private by design: the extension talks only to the providers you connect. There's no analytics, no ads and no server in between. When you create an alias, the address of the site you're on is sent to your provider so it can show what the alias is for.

This is an unofficial extension. It isn't made or endorsed by Fastmail, SimpleLogin or Forward Email.

Source code: https://github.com/sethhorsley/email-aliases

## Links

- Homepage: https://github.com/sethhorsley/email-aliases
- Support: https://github.com/sethhorsley/email-aliases/issues
- Privacy policy: https://github.com/sethhorsley/email-aliases/blob/main/PRIVACY.md

## Single purpose (Chrome)

Create and manage the user's email aliases at the alias providers they connect.

## Permission reasons (Chrome)

- **storage:** saves the user's API keys and settings, and a copy of their alias list so the popup opens quickly.
- **activeTab:** reads the current tab's address when the user opens the popup, to suggest an alias name and record which site the alias is for.
- **clipboardWrite:** copies an alias when the user creates or clicks one.
- **Host access to api.fastmail.com, app.simplelogin.io and api.forwardemail.net:** calls the APIs of the alias providers the user has connected. No other sites are accessed.
- **Remote code:** none. All code is in the package.

## Data use (Chrome)

Tick:

- **Authentication information:** the user's API keys, sent only to the provider each belongs to.
- **Personally identifiable information:** the user's email aliases, and the forwarding addresses their provider returns with them.
- **Web history:** the address of the current site, sent to the user's provider when they create an alias.

Then tick all three statements: data isn't sold, isn't used for unrelated purposes, and isn't used for creditworthiness.

## Notes for reviewers

The extension does nothing until an API key is added, so testing needs one.

1. Open the popup, choose a provider, paste the API key and press Save.
2. The popup lists the account's aliases. Press "Create alias" to make one for the current site.
3. Click "View" on an alias to turn it off, edit its description or delete it.

Test account: (add a throwaway account's API key in the store form, never in this file)

Firefox: the code is bundled and minified by WXT (Vite). Build steps are in README.md in the source zip. The two `innerHTML` warnings come from bundled libraries, not the extension's own code.
