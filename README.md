# Sticker booth

A full-screen Y2K photo booth in the browser. Snap a photo (3-2-1 countdown) or pick one from your camera roll, and it makes three different sticker layouts: **corners**, **cluster** and **sprinkle**. Pick your favourite, keep it, and save it. Stickers go right on the photo, with a digicam-style date stamp.

- Plain HTML, CSS and JavaScript (`index.html`, `style.css`, `app.js`). Stickers live in `stickers/`.
- Everything runs on your device. No photos are uploaded anywhere.
- Hosted on GitHub Pages; the camera needs https, which Pages provides.

To add a sticker: drop a transparent PNG into `stickers/` and add its name to `NAMES` in `app.js`.
