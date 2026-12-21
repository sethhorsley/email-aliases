# Email Aliases

A browser extension to create and manage email aliases with [Fastmail](https://www.fastmail.com), [SimpleLogin](https://simplelogin.io) and [Forward Email](https://forwardemail.net), all in one list.

- Create an alias for the site you're on: open the popup and press Enter. It's copied to your clipboard.
- Choose the domain and prefix, or let the provider pick a random address.
- Search, sort and copy all your aliases, whichever provider they're with.
- Turn aliases on or off, edit their description, or delete them.

You need an account and an API key with at least one of the providers. Keys are entered in the extension's settings. See the [privacy policy](PRIVACY.md) for what's stored and sent.

This is an unofficial extension. It isn't made or endorsed by Fastmail, SimpleLogin or Forward Email.

## Build

Needs [Node.js](https://nodejs.org) (built with 26.13.1) and [pnpm](https://pnpm.io) (built with 12.3.4), on macOS, Linux or Windows.

```sh
pnpm install --frozen-lockfile
pnpm build           # Chrome:  .output/chrome-mv3
pnpm build:firefox   # Firefox: .output/firefox-mv2
pnpm build:safari    # Safari:  .output/safari-mv2 (used by the Xcode project)
```

Then load the folder:

- **Chrome:** `chrome://extensions` → turn on Developer mode → Load unpacked.
- **Firefox (142 or later):** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → pick `manifest.json`.
- **Safari (macOS 14 or iOS 17 and later, needs Xcode):** open `safari/Email Aliases/Email Aliases.xcodeproj`, choose your team under Signing & Capabilities, pick the macOS or iOS scheme and press Run. Then turn the extension on: Safari → Settings → Extensions on a Mac, or Settings → Apps → Safari → Extensions on iPhone and iPad.

## Develop

```sh
pnpm dev             # or pnpm dev:firefox
pnpm test
pnpm compile         # type check
```

Built with [WXT](https://wxt.dev), React and Tailwind CSS. Each provider's API client is in `providers/`, and `lib/providers.ts` lists them.

## Release

`pnpm zip` and `pnpm zip:firefox` write the store uploads to `.output/`. The Firefox command also makes the source code zip that Mozilla asks for. For Safari, run `pnpm build:safari`, set the same version in Xcode, then Product → Archive for each scheme. The store listing text is in `store/listing.md`.
