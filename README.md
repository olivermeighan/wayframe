# Wayframe — Journey Recorder

A zero-cost-first prototype for recording GPS journeys, matching sparse GPS samples to mapped roads, simplifying routes and replaying them as an animated map.

## What's included

- Responsive web app designed for iPhone and desktop.
- GPS journey recording with start, pause, resume and finish.
- Local browser storage for the latest journey.
- GPX import and GPX download.
- Route simplification using the Douglas–Peucker algorithm.
- Optional road map matching through the public OSRM demo service for driving/motorcycle journeys.
- Animated route playback.
- Browser-generated WebM video export where supported.
- PWA manifest and service worker shell cache.

## Publish using GitHub Pages

1. Create a GitHub account if you don't already have one.
2. Create a new **public** repository, for example `wayframe`.
3. Upload the contents of this folder to the repository's root (not the ZIP itself).
4. In the repository, open **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Choose branch `main` and folder `/ (root)`, then Save.
7. Wait for GitHub Pages to publish. Your app URL will look like `https://YOUR-USERNAME.github.io/wayframe/`.
8. Open that URL in Safari on your iPhone. Tap **Share → Add to Home Screen**.

GitHub Pages serves the site over HTTPS, which is required for browser geolocation.

## Important prototype limitations

- **Background recording:** This is a web app, not a native iOS app. iOS may suspend Safari/PWA activity when the screen is locked or the app is backgrounded. Do not rely on this prototype to record a complete journey with the phone locked. A native iOS app with Core Location background capabilities is required for dependable all-day recording.
- **Map matching:** The app uses the public OSRM demo endpoint for driving and motorcycle routes. It is a shared demonstration service, not a production API or guaranteed service. It is not used for walking, cycling or boat tracks. Map matching may fail for sparse points, ferries, off-road tracks or ambiguous parallel roads; the app falls back to a simplified GPS trace.
- **Sampling:** Browser GPS updates are opportunistic; the app requests high accuracy and filters drift/jumps, but it does not guarantee a fixed 5–15 second interval.
- **Maps:** Map tiles come from OpenStreetMap's community tile service. Follow its tile usage policy; do not bulk-download tiles or treat the public tile server as a commercial hosting service.
- **Video export:** The prototype exports a simple animated route video as WebM where MediaRecorder is supported. It is not yet a cinematic 3D terrain renderer or guaranteed MP4 exporter.
- **Privacy:** Coordinates remain in local browser storage in this prototype, except that driving GPS coordinates are sent to the OSRM demo service when map matching is requested. Do not use sensitive journeys for testing if you do not want those coordinates sent to that third party.

## Suggested next steps

1. Test with the built-in sample journey.
2. Import a GPX track from a watch, bike computer or another tracking app.
3. Test on a real phone over HTTPS.
4. Validate road matching against known routes.
5. If the concept is promising, build a native iOS recorder and a more polished rendering pipeline.

## Technologies

- HTML, CSS and vanilla JavaScript
- Leaflet map library
- OpenStreetMap map tiles
- OSRM Match API (public demo endpoint)
- Browser Geolocation, localStorage, MediaRecorder and PWA APIs
