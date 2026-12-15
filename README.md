# Road Trip Weather

A small web app for checking the weather along a drive at the hour you will actually be there. Departure times default to the America/Detroit clock, and each stop is labeled in that place's own time zone.

**Live site:** [https://krishnakp385.github.io/road-trip-weather/](https://krishnakp385.github.io/road-trip-weather/)

Installable as a home-screen app (PWA) on iPhone and Android. The app shell works offline; planning a drive still needs a network connection for routing and forecasts.

Enter a start and destination (Troy, MI to Chicago, IL is the obvious one), add stops if you want, and pick a departure any day in the next 2 weeks. The map colors the route by conditions. The list shows the ETA, temperature, precipitation, wind, visibility, and hazard warnings. Active National Weather Service alerts are included for drives in the United States.

Shift the departure with the slider to compare leaving earlier or later. That comparison uses the forecast already loaded, so it updates immediately. A short suggestion checks nearby hours and, when one is clearly calmer, offers it.

Recent trips and the unit choice (°F and miles, or °C and kilometers) stay in this browser.

## Run it

```bash
npm install
npm run dev
```

Open the local URL Vite prints. `npm test` runs the unit tests. `npm run build` (and `npm run build:pages`) typecheck and build for GitHub Pages with `base` `/road-trip-weather/`. For root-path hosts, use `npm run build:root` (`BASE_PATH=/`).

Pushes to `main` deploy through GitHub Actions to GitHub Pages.

## Data

No API keys are required.

- Forecasts: [Open-Meteo](https://open-meteo.com/)
- Driving route and typical travel time: the public [OSRM](https://project-osrm.org/) demo (no live traffic)
- Place search and town names: [Photon](https://photon.komoot.io/) (OpenStreetMap). Search is debounced, and town lookups happen only when a trip is planned.
- Alerts: [api.weather.gov](https://www.weather.gov/documentation/services-web-api)
- Map tiles: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors

Hourly forecasts cover about the next 16 days. ETAs follow typical driving time, not current congestion.
