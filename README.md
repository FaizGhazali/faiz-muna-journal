# Faiz & Muna's Journal

A private two-person journal for weight, BMI, exercise and daily notes. It installs on a phone like an app and works offline.

**Live site:** [faiz-muna-journal-c43ab.web.app](https://faiz-muna-journal-c43ab.web.app/)

Built with plain HTML, CSS and JavaScript (no framework, no build step), hosted on Firebase with data in Firestore.

## Run it locally

```bash
npm ci
npm run dev
```

The app opens at http://localhost:5000 and the emulator UI at http://localhost:4000. See [CLAUDE.md](CLAUDE.md) for how it works.

## Chess Replay

Open **Grow → Pursuits → Chess** or use the Chess Replay shortcut on the sign-in page. Paste a PGN, swipe through the moves and tap **Flip** to change sides. **Full screen** hides the controls for a screenshot. Tap the board to bring them back.

The standalone viewer at `/chess.html` runs locally with chess.js 1.4.0 (BSD-2-Clause, license in `public/logic/vendor/chess.js`). Sharing puts the main line, starting position, result, selected move, orientation and optional player details in the URL fragment. Anyone with the link can replay the game without signing in. No journal data is included.
