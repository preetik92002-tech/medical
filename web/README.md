# web/ — the app (plain HTML, CSS, JS; no build step)

| File | Job |
|---|---|
| `index.html` | All screens: Home, Live (Hand / Body), 3D, Study, Ultrasound, Quiz. |
| `app.js` | Tabs, cards, quiz, languages, loads each screen only when opened. |
| `live.js`, `finger3d.js` | Hand live: the cut finger that follows your finger. |
| `body.js` | Body live: pose tracking, skin, muscles and labels on you. |
| `camera.js`, `hand.js` | Camera + MediaPipe hand points; our movement model in the browser. |
| `explore3d.js`, `regions3d.js` | 3D atlas viewer and the region file loader. |
| `topics.js`, `progress.js`, `atlas.js`, `draw.js` | Study screen, progress, plates, ultrasound drawing. |
| `i18n.js` | UI languages and Latin/Hindi part names. |
| `recorder.js` | Records 21 hand points (never video) with consent. |
| `atlas/` | Region files and Gray's 1918 plates. |
| `vendor/` | three.js and MediaPipe, self-hosted (see NOTICE). |
| `models/` | Our trained movement model. |
