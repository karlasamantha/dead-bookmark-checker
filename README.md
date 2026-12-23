# Dead Bookmark Checker

A small Chrome extension that opens your bookmarks a few at a time, finds pages that no longer exist, and removes the ones you confirm. It can also find duplicate bookmarks.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder.

## Use

1. Open **Dead Bookmark Checker** from the Extensions menu (puzzle icon).
2. Tick the folders to check and click **Check bookmarks**. Links open in background tabs, three at a time, and close by themselves.
3. Review the **Dead** list, untick anything you want to keep, and click **Remove ticked bookmarks**.

**Undo last removal** restores the most recent removal. Keep the checker tab open while it runs: closing it loses the results.

## Find duplicates

Tick the folders to compare and click **Find duplicates**. This opens no pages.

- Two bookmarks are duplicates when their addresses match, ignoring only `http` or `https`, a trailing `/`, and tracking tags such as `utm_source` and `fbclid`.
- The oldest copy is kept unless you choose another. The copy to keep cannot be removed.
- Extra copies in the same folder start ticked. Copies in different folders are listed but start unticked.
- Nothing goes until you click **Remove ticked duplicates**, and **Undo last removal** restores it.

## How it decides

| List | Meaning |
| --- | --- |
| Dead | An HTTP error such as 404, 410, 500 or 503, or the page says it was not found in its title, its headings or, on short pages, its text (English and Portuguese). Server errors (5xx) are tried twice |
| Unclear | Sign-in or access refusals (HTTP 401, 403, 407, 429), blocked checks, blank pages, failed loads, pages that never finish loading, redirects to the home page |
| Working | Everything else |

Of these lists, only bookmarks in Dead can be removed. Detection can be wrong: some sites show "not found" when you are signed out, so review the list first.

An HTTP error sent with an empty body is listed as Unclear: Chrome shows its own error page there, and extensions cannot read it.

## Privacy

Everything runs in your browser, and the extension sends no data to its author or any other service. It does open each bookmark in the folders you tick, using your signed-in browser session.

| Permission | Why |
| --- | --- |
| `bookmarks` | List, remove and restore bookmarks |
| `tabs`, `scripting`, access to all sites | Open each link and read whether the page is missing |
| `storage` | Remember the last removal for undo |

## Development

```bash
npm install
npm test
npm run lint
```

## License

[MIT](LICENSE)
