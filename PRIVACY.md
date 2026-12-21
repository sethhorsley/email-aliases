# Privacy policy

Last updated: December 21, 2026

This policy covers the Email Aliases browser extension.

**In short:** the extension talks only to the alias providers you connect (Fastmail, SimpleLogin or Forward Email). Its developer runs no server for it and receives none of your data. There are no analytics, ads or trackers.

## What is stored in your browser

- **API keys** you enter, and your settings. These are in the browser's sync storage: if you have browser sync turned on, your browser vendor (such as Google or Mozilla) copies them to your other signed-in browsers.
- **A copy of your aliases** and their details as the provider returns them, such as descriptions, the sites they're for, when they last received mail, and the addresses they forward to. This makes the popup open quickly.
- **Your providers' domain lists**, the domain you last picked, and your sort order.
- **A count of requests** made to each provider in the last day: only the time and result code of each.

Everything except the API keys and settings stays on your device.

## What is sent, and to whom

Requests go over HTTPS, directly from your browser to the providers you've connected:

- **Your API key** for that provider, to sign in to its API.
- **When you create an alias:** the prefix and domain you chose, and the address of the website in your current tab (for example `https://shop.example.com`, without the page or anything after it), so the provider can show what the alias is for.
- **When you change an alias:** the change itself, such as a new description, turning it off or deleting it.

Opening the popup also fetches your aliases from each connected provider.

What a provider does with this data is covered by its own policy: [Fastmail](https://www.fastmail.com/policies/privacy/), [SimpleLogin](https://simplelogin.io/privacy/), [Forward Email](https://forwardemail.net/privacy).

## Browsing data

The extension reads the address of your current tab only when you open its popup, to suggest an alias name. It's sent only if you create an alias, and only to the provider you create it with. The extension doesn't read page contents or your browsing history.

## No selling or sharing

Your data isn't sold, used for advertising, used to judge creditworthiness, or given to anyone other than the provider you chose. The use of information received from the browser complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements.

## Deleting your data

Removing a provider in the extension's settings deletes its API key and settings, the copy of its aliases and domains, and its request count. Uninstalling the extension deletes what it stored on that device. Aliases you've created stay with your provider until you delete them there.

You can also revoke an API key at any time in the provider's own settings.

## Changes and contact

Changes to this policy are published on this page. For questions, [open an issue](https://github.com/sethhorsley/email-aliases/issues). Issues are public, so don't include API keys or private addresses.
