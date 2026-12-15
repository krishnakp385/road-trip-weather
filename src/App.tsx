import { useEffect, useMemo, useRef, useState } from "react";
import { Alerts } from "./components/Alerts";
import { MapView } from "./components/MapView";
import { Timeline } from "./components/Timeline";
import { TripForm, type StopDraft } from "./components/TripForm";
import { HOME_PLACE } from "./lib/geocode";
import { isAbort } from "./lib/http";
import { planTrip } from "./lib/plan";
import { loadStore, rememberTrip, saveStore, tripLabel } from "./lib/storage";
import {
  clampDepartureDate,
  departureDayOptions,
  departureWindowBounds,
  fieldsFromUtc,
  formatLongWhen,
  HOME_TZ,
  nextFutureFields,
  zonedTimeToUtcFromFields,
} from "./lib/time";
import { buildDriveView, suggestDeparture, zoneLabel } from "./lib/view";
import type { Place, PlannedTrip, SavedTrip, Units } from "./types";

const LEGEND = [
  { kind: "fair", label: "Clear" },
  { kind: "rain", label: "Rain" },
  { kind: "snow", label: "Snow" },
  { kind: "ice", label: "Ice" },
  { kind: "fog", label: "Fog" },
  { kind: "wind", label: "Wind" },
  { kind: "severe", label: "Severe" },
] as const;

function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatch(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return match;
}

export function App() {
  const initial = fieldsFromUtc(Date.now(), HOME_TZ);
  const [units, setUnits] = useState<Units>("imperial");
  const [recent, setRecent] = useState<SavedTrip[]>([]);
  const [ready, setReady] = useState(false);
  const [originText, setOriginText] = useState(HOME_PLACE.label);
  const [origin, setOrigin] = useState<Place | null>(HOME_PLACE);
  const [destinationText, setDestinationText] = useState("");
  const [destination, setDestination] = useState<Place | null>(null);
  const [stops, setStops] = useState<StopDraft[]>([]);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [offsetHours, setOffsetHours] = useState(0);
  const [trip, setTrip] = useState<PlannedTrip | null>(null);
  const [planning, setPlanning] = useState(false);
  const [phase, setPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const narrow = useMedia("(max-width: 860px)");

  useEffect(() => {
    const store = loadStore();
    setUnits(store.units);
    setRecent(store.recent);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveStore({ units, recent });
  }, [units, recent, ready]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const zone = origin?.timeZone || HOME_TZ;
  const dayOptions = useMemo(() => departureDayOptions(zone), [zone]);
  const windowBounds = useMemo(() => departureWindowBounds(zone), [zone]);
  const baseMs = useMemo(() => {
    try {
      return zonedTimeToUtcFromFields(date, time, zone).getTime();
    } catch {
      return Date.now();
    }
  }, [date, time, zone]);
  const departureMs = baseMs + offsetHours * 3_600_000;

  useEffect(() => {
    const clamped = clampDepartureDate(date, zone);
    if (clamped !== date) setDate(clamped);
  }, [date, zone]);
  const view = useMemo(() => (trip ? buildDriveView(trip, departureMs, units) : null), [trip, departureMs, units]);
  const suggestion = useMemo(() => (trip ? suggestDeparture(trip, baseMs) : null), [trip, baseMs]);
  const showForm = editing || !narrow || !trip;
  const stale = Boolean(
    trip &&
      (originText.trim() !== trip.origin.label ||
        destinationText.trim() !== trip.destination.label ||
        stops.filter((stop) => stop.text.trim()).map((stop) => stop.text.trim()).join("|") !==
          trip.stops.map((stop) => stop.label).join("|")),
  );

  async function runPlan(args: {
    origin: Place | null;
    originText: string;
    destination: Place | null;
    destinationText: string;
    stops: StopDraft[];
    departureMs: number;
  }) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPlanning(true);
    setError(null);
    setPhase("Finding places");
    try {
      const planned = await planTrip(
        {
          origin: args.origin,
          originText: args.originText,
          destination: args.destination,
          destinationText: args.destinationText,
          stops: args.stops.map((stop) => ({ text: stop.text, place: stop.place })),
          departureMs: args.departureMs,
        },
        ctrl.signal,
        setPhase,
      );
      if (ctrl.signal.aborted) return;
      setTrip(planned);
      setOrigin(planned.origin);
      setOriginText(planned.origin.label);
      setDestination(planned.destination);
      setDestinationText(planned.destination.label);
      setStops(planned.stops.map((place) => ({ key: crypto.randomUUID(), text: place.label, place })));
      setSelectedId(null);
      setRecent((current) => rememberTrip(current, planned, args.departureMs));
      if (window.matchMedia("(max-width: 860px)").matches) setEditing(false);
    } catch (err) {
      if (isAbort(err)) return;
      setError(err instanceof Error ? err.message : "Something went wrong planning that drive.");
    } finally {
      if (abortRef.current === ctrl) {
        setPlanning(false);
        setPhase(null);
      }
    }
  }

  function onPlan() {
    const ms = departureMs;
    const fields = fieldsFromUtc(ms, zone);
    setDate(fields.date);
    setTime(fields.time);
    setOffsetHours(0);
    void runPlan({ origin, originText, destination, destinationText, stops, departureMs: ms });
  }

  function onRecent(saved: SavedTrip) {
    const fields = nextFutureFields(saved.departureMs, saved.origin.timeZone);
    const dateValue = clampDepartureDate(fields.date, saved.origin.timeZone);
    const ms = zonedTimeToUtcFromFields(dateValue, fields.time, saved.origin.timeZone).getTime();
    const nextStops = saved.stops.map((place) => ({ key: crypto.randomUUID(), text: place.label, place }));
    setOrigin(saved.origin);
    setOriginText(saved.origin.label);
    setDestination(saved.destination);
    setDestinationText(saved.destination.label);
    setStops(nextStops);
    setDate(dateValue);
    setTime(fields.time);
    setOffsetHours(0);
    setEditing(true);
    void runPlan({
      origin: saved.origin,
      originText: saved.origin.label,
      destination: saved.destination,
      destinationText: saved.destination.label,
      stops: nextStops,
      departureMs: ms,
    });
  }

  function onNow() {
    const fields = fieldsFromUtc(Date.now(), zone);
    setDate(fields.date);
    setTime(fields.time);
    setOffsetHours(0);
  }

  function applySuggestion(ms: number) {
    const fields = fieldsFromUtc(ms, trip?.origin.timeZone || zone);
    setDate(clampDepartureDate(fields.date, trip?.origin.timeZone || zone));
    setTime(fields.time);
    setOffsetHours(0);
  }

  function setDepartureDate(value: string) {
    setDate(clampDepartureDate(value, zone));
    setOffsetHours(0);
  }

  const offsetNote =
    offsetHours === 0
      ? null
      : `${Math.abs(offsetHours)} hour${Math.abs(offsetHours) === 1 ? "" : "s"} ${offsetHours < 0 ? "earlier" : "later"} than the date and time you set.`;
  const onSuggestedTime = Boolean(suggestion && Math.abs(departureMs - suggestion.departureMs) < 45 * 60_000);

  return (
    <div className="app">
      <div className="sidebar">
        <header className="masthead">
          <div className="brand-row">
            <div className="brand">
              <svg className="mark" viewBox="0 0 36 36" aria-hidden="true">
                <rect width="36" height="36" rx="10" fill="#f3d2b6" />
                <path d="M7 24c4-9 7-9 11 0s7 9 11 0" fill="none" stroke="#8e3410" strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="18" cy="13" r="3" fill="#1f7a45" />
              </svg>
              <div>
                <p className="eyebrow">Weather when you get there</p>
                <h1>Road Trip Weather</h1>
              </div>
            </div>
            <button
              type="button"
              className="units"
              aria-pressed={units === "metric"}
              aria-label={units === "imperial" ? "Switch to Celsius and kilometers" : "Switch to Fahrenheit and miles"}
              onClick={() => setUnits((current) => (current === "imperial" ? "metric" : "imperial"))}
            >
              {units === "imperial" ? "°F · mi" : "°C · km"}
            </button>
          </div>
          <p className={`summary tone-${view?.summary.tone ?? "calm"}`} aria-live="polite">
            {view ? view.summary.text : "See the weather for the hour you'll actually be there."}
          </p>
          {view && <p className="stats">{view.stats}</p>}
          {view && view.alerts.length > 0 && (
            <p className="alert-chip">
              {view.alerts.length} active alert{view.alerts.length === 1 ? "" : "s"} along the route
            </p>
          )}
          {suggestion && view && (
            <div className="suggestion">
              <div>
                <p>{suggestion.text}</p>
                <p className="suggestion-detail">{suggestion.detail}</p>
              </div>
              {suggestion.better && !onSuggestedTime && (
                <button type="button" onClick={() => applySuggestion(suggestion.departureMs)}>
                  Use this time
                </button>
              )}
            </div>
          )}
        </header>

        <div className="form-wrap">
          {showForm ? (
            <TripForm
              originText={originText}
              origin={origin}
              destinationText={destinationText}
              destination={destination}
              stops={stops}
              date={date}
              time={time}
              offsetHours={offsetHours}
              readout={formatLongWhen(new Date(departureMs), zone)}
              offsetNote={offsetNote}
              zoneName={zoneLabel(zone, departureMs)}
              dayOptions={dayOptions}
              minDate={windowBounds.min}
              maxDate={windowBounds.max}
              recent={recent}
              planning={planning}
              phase={phase}
              error={error}
              hasTrip={Boolean(trip)}
              stale={stale}
              onOriginText={setOriginText}
              onOrigin={setOrigin}
              onDestinationText={setDestinationText}
              onDestination={setDestination}
              onStops={setStops}
              onDate={setDepartureDate}
              onTime={(value) => {
                setTime(value);
                setOffsetHours(0);
              }}
              onOffset={setOffsetHours}
              onNow={onNow}
              onPlan={onPlan}
              onRecent={onRecent}
            />
          ) : (
            trip && (
              <button type="button" className="compact" onClick={() => setEditing(true)}>
                <span>{tripLabel(trip)}</span>
                <span>{formatLongWhen(new Date(departureMs), trip.origin.timeZone)}</span>
                <span className="edit">Edit</span>
              </button>
            )
          )}
        </div>

        <div className="drive">
          {view && trip && (
            <>
              <Alerts alerts={view.alerts} error={trip.alertsError} checked={trip.checksAlerts} timeZone={trip.origin.timeZone} />
              <Timeline points={view.points} selectedId={selectedId} onSelect={setSelectedId} />
            </>
          )}
          <footer className="credits">
            Forecasts from Open-Meteo. Driving time from the public OSRM demo, without live traffic. Alerts from the National Weather
            Service. Places from Photon. Map data © OpenStreetMap contributors.
          </footer>
        </div>
      </div>

      <div className="map-wrap">
        <MapView
          segments={view?.segments ?? []}
          points={view?.points ?? []}
          selectedId={selectedId}
          routeKey={trip?.id ?? "none"}
          unitsImperial={units === "imperial"}
          onSelect={setSelectedId}
        />
        {view && (
          <ul className="legend" aria-label="Route colors">
            {LEGEND.map((item) => (
              <li key={item.kind}>
                <i className={`pin pin-${item.kind}`} aria-hidden="true" />
                {item.label}
              </li>
            ))}
          </ul>
        )}
        {!view && (
          <div className="map-empty">
            <p>The drive will show up here, colored by the weather you'll meet on the way.</p>
          </div>
        )}
      </div>
    </div>
  );
}
