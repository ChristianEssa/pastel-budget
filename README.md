# Pastel Budget

A swipe-to-log daily budget for iPhone, built as a web app you add to your Home Screen. Everything is stored on the phone; nothing is sent anywhere.

## How it works

- **Month's money** is set on the Budget tab. Each day gets what's left ÷ the days left in that month, so changing it mid-month only affects today onward.
- **Weeks** run Monday to Sunday. The home screen shows how far over or under you are this week and what to aim for today; it resets every Monday.
- **Colours:** the day turns yellow when you're over its budget and red at $50 or more over.
- **Months** never carry over. History records how far over or under each one finished.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The app |
| `budget.js` | Budget math (no UI), tested in `tests/` |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and Home Screen install |
| `tools/make-icons.mjs` | Redraws the icons |

## Run it on this PC

```bash
npm run serve
```

Then open http://localhost:5173. Run the tests with `npm test`.

## Put it on your iPhone

The app needs to be hosted on an HTTPS address to install properly and work offline. Any static host works (GitHub Pages, Netlify, Cloudflare Pages). Upload every file in this folder except `tests/`, `tools/` and `.claude/`.

Then on the iPhone:

1. Open the address in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**.
3. Open it from the Home Screen icon. It runs full screen and works without a connection.

After you upload changes, open the app twice: the first launch downloads the update, the second uses it. When you change the list of files in `sw.js`, bump its `CACHE` name.

## Backups

Your data lives only on the phone. Use **Settings → Save a backup file** now and then, and **Restore from a backup file** to bring it back (for example on a new phone). Deleting the Home Screen app deletes its data.
