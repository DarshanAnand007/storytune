# Story Suggest

Pick a photo, and captions show up right on it. Tap through them like stories, pick a song, and share to Instagram.

## Start it on your computer

You need Node 22 or newer, and a Gemini key from Google AI Studio.

1. Save the key outside this folder. Run this, paste the key, and press Enter. Nothing shows while you paste.

   ```
   mkdir -p ~/.config/story-suggest && read -rs K && printf %s "$K" > ~/.config/story-suggest/gemini-key && chmod 600 ~/.config/story-suggest/gemini-key; unset K
   ```

2. Run `npm install`, then `npm start`. It prints a link for this computer, and a link and QR code for a phone on the same Wi-Fi.

## Put it on Cloudflare

```
npx wrangler login
npx wrangler deploy
npx wrangler secret put GEMINI_API_KEY < ~/.config/story-suggest/gemini-key
npx wrangler secret put ACCESS_CODE
```

For the access code, make up at least 12 letters and numbers. `deploy` prints your link. Open it on a phone with the code at the end: `https://YOUR-LINK/#code=YOUR-CODE`

## Test it on an iPhone

Use the Cloudflare link in Safari. The Wi-Fi link is fine for a quick look, but iPhones only allow Share on https links.

- [ ] Choose a photo. The privacy page comes first, and nothing is sent before you agree.
- [ ] Captions appear within about 10 seconds. Tap right and left.
- [ ] Drag a caption. Tap it and change the words.
- [ ] Type "it's Bruno's first winter" in the box. The keyboard must not cover it.
- [ ] Pick a song and tap Use. Paste the name into Notes.
- [ ] Tap Share story, choose Instagram, then Story. The picture must be sharp and complete.
- [ ] In Instagram: stickers, Music, paste the song name.
- [ ] In Safari: Share, Add to Home Screen. Open it from there. It asks for the code once.

## How it works

```
iPhone                        Cloudflare                  Outside
public/  --small photo-->     src/worker.js  --photo-->   Google Gemini
         <--captions, songs-- (checks)       --names-->   Apple song search
```

| File | Job |
|---|---|
| `public/app.js` | Runs the page |
| `public/stage.js`, `public/story.js` | Tapping and dragging, and drawing the picture |
| `public/photo.js`, `public/heic.js` | Open photos and make the small copy without location |
| `src/worker.js` | Checks the limit, the code and the input. Adds security headers |
| `src/prompt.js` | Everything the AI is told |
| `src/gemini.js`, `src/songs.js` | Talk to Google and Apple |

The finished picture is made on the phone. There is no database, and Cloudflare logs are turned off.

## Tests

| Command | What it does |
|---|---|
| `npm test` | Server and drawing, in a second |
| `npm run test:browser` | Uses the page like a person, in Safari's engine. First time: `npx playwright install webkit` |
| `npm run test:captions` | Shows real captions for 14 cases. Uses your Gemini key |

## Before opening it to everyone

- Move the key to Google's paid plan, and set `GEMINI_PLAN` to `"paid"` in `wrangler.jsonc`. On the free plan, photos of people should not be sent, and Google may read what is sent.
- Set a spending limit in Google Cloud.
- Put a real contact in the privacy page, in `public/index.html`, and have someone check it against India's data protection law.
- Google's terms do not allow apps likely to be used by people under 18.

## Credits

Sample photo by Matthew Wiebe on Unsplash. Fonts: Yatra One, Kalam, Teko and Tiro Devanagari Hindi (SIL Open Font License, in `public/fonts`). HEIC reading: libheif (LGPL, in `public/vendor`).
