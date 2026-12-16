# Meme cam

Make a face, hold it for 2 seconds, and the matching meme pops up over it, live.

| Face | Meme |
|---|---|
| Open mouth / wide eyes | Wide-eyed turtle |
| Big smile | Cat with paws up |
| Half-closed eyes | Unimpressed fox |
| Looking sideways | Side-eye puppet |
| Frown | Clenched fist |

Tap the shutter to freeze the shot, then Save.

Face tracking runs entirely in your browser with Google's MediaPipe Face Landmarker (loaded from jsDelivr). No photos are uploaded.

Plain HTML, CSS and JavaScript (`index.html`, `style.css`, `app.js`). Meme stickers live in `memes/`. To tune what counts as each face, edit `classify()` in `app.js`.
