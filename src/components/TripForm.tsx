import { useEffect, useRef } from "react";
import { PlaceField } from "./PlaceField";
import { tripLabel } from "../lib/storage";
import type { DayOption } from "../lib/time";
import type { Place, SavedTrip } from "../types";

export type StopDraft = { key: string; text: string; place: Place | null };

type Props = {
  originText: string;
  origin: Place | null;
  destinationText: string;
  destination: Place | null;
  stops: StopDraft[];
  date: string;
  time: string;
  offsetHours: number;
  readout: string;
  offsetNote: string | null;
  zoneName: string;
  dayOptions: DayOption[];
  minDate: string;
  maxDate: string;
  recent: SavedTrip[];
  planning: boolean;
  phase: string | null;
  error: string | null;
  hasTrip: boolean;
  stale: boolean;
  onOriginText: (text: string) => void;
  onOrigin: (place: Place | null) => void;
  onDestinationText: (text: string) => void;
  onDestination: (place: Place | null) => void;
  onStops: (stops: StopDraft[]) => void;
  onDate: (date: string) => void;
  onTime: (time: string) => void;
  onOffset: (hours: number) => void;
  onNow: () => void;
  onPlan: () => void;
  onRecent: (trip: SavedTrip) => void;
};

export function TripForm(props: Props) {
  const bias = props.origin ? { lat: props.origin.lat, lon: props.origin.lon } : { lat: 42.6056, lon: -83.1499 };
  const dayStripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const selected = dayStripRef.current?.querySelector<HTMLButtonElement>("[aria-pressed='true']");
    selected?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [props.date]);

  function updateStop(key: string, patch: Partial<StopDraft>) {
    props.onStops(props.stops.map((stop) => (stop.key === key ? { ...stop, ...patch } : stop)));
  }

  function moveStop(key: string, dir: number) {
    const index = props.stops.findIndex((stop) => stop.key === key);
    const nextIndex = index + dir;
    if (index < 0 || nextIndex < 0 || nextIndex >= props.stops.length) return;
    const next = props.stops.slice();
    const [row] = next.splice(index, 1);
    next.splice(nextIndex, 0, row);
    props.onStops(next);
  }

  return (
    <form
      className="trip-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.planning) props.onPlan();
      }}
    >
      <PlaceField
        id="origin"
        label="From"
        text={props.originText}
        place={props.origin}
        placeholder="Troy, MI"
        bias={{ lat: 42.6056, lon: -83.1499 }}
        onText={props.onOriginText}
        onPlace={props.onOrigin}
      />

      <div className="stops">
        {props.stops.map((stop, index) => (
          <div className="stop" key={stop.key}>
            <PlaceField
              id={`stop-${stop.key}`}
              label={`Stop ${index + 1}`}
              text={stop.text}
              place={stop.place}
              placeholder="Ann Arbor, MI"
              bias={bias}
              onText={(text) => updateStop(stop.key, { text })}
              onPlace={(place) => updateStop(stop.key, { place })}
            />
            <div className="stop-actions">
              <button type="button" onClick={() => moveStop(stop.key, -1)} disabled={index === 0} aria-label={`Move stop ${index + 1} up`}>
                Up
              </button>
              <button
                type="button"
                onClick={() => moveStop(stop.key, 1)}
                disabled={index === props.stops.length - 1}
                aria-label={`Move stop ${index + 1} down`}
              >
                Down
              </button>
              <button type="button" onClick={() => props.onStops(props.stops.filter((item) => item.key !== stop.key))} aria-label={`Remove stop ${index + 1}`}>
                Remove
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="text-btn"
          disabled={props.stops.length >= 5}
          onClick={() => props.onStops([...props.stops, { key: crypto.randomUUID(), text: "", place: null }])}
        >
          Add a stop
        </button>
      </div>

      <PlaceField
        id="destination"
        label="To"
        text={props.destinationText}
        place={props.destination}
        placeholder="Chicago, IL"
        bias={bias}
        onText={props.onDestinationText}
        onPlace={props.onDestination}
      />

      <fieldset className="when-set">
        <legend>Departure · {props.zoneName}</legend>
        <p className="hint">Any day in the next 2 weeks, in the clock where the drive starts.</p>

        <div className="day-strip" ref={dayStripRef} role="listbox" aria-label="Departure day">
          {props.dayOptions.map((day) => (
            <button
              key={day.date}
              type="button"
              role="option"
              aria-selected={day.date === props.date}
              aria-pressed={day.date === props.date}
              className={day.date === props.date ? "day-chip is-selected" : "day-chip"}
              onClick={() => props.onDate(day.date)}
            >
              <span className="day-chip-week">{day.isToday ? "Today" : day.isTomorrow ? "Tmrw" : day.weekday}</span>
              <span className="day-chip-num">{day.day}</span>
              <span className="day-chip-month">{day.month}</span>
            </button>
          ))}
        </div>

        <div className="when">
          <input
            aria-label="Departure date"
            type="date"
            min={props.minDate}
            max={props.maxDate}
            value={props.date}
            onChange={(event) => props.onDate(event.target.value)}
            required
          />
          <input aria-label="Departure time" type="time" value={props.time} onChange={(event) => props.onTime(event.target.value)} required />
        </div>
        <div className="chips">
          <button type="button" onClick={props.onNow}>
            Now
          </button>
          <button type="button" aria-pressed={props.time === "08:00"} onClick={() => props.onTime("08:00")}>
            8 AM
          </button>
          <button type="button" aria-pressed={props.time === "12:00"} onClick={() => props.onTime("12:00")}>
            Noon
          </button>
          <button type="button" aria-pressed={props.time === "17:00"} onClick={() => props.onTime("17:00")}>
            5 PM
          </button>
        </div>
      </fieldset>

      <div className="shift">
        <div className="shift-top">
          <span>Leave earlier or later</span>
          <span>{props.offsetHours === 0 ? "Set time" : props.offsetHours > 0 ? `+${props.offsetHours}h` : `${props.offsetHours}h`}</span>
        </div>
        <div className="shift-row">
          <button type="button" aria-label="One hour earlier" onClick={() => props.onOffset(Math.max(-6, props.offsetHours - 1))}>
            −1h
          </button>
          <input
            type="range"
            min={-6}
            max={8}
            step={1}
            value={props.offsetHours}
            aria-label="Shift departure time"
            aria-valuetext={props.readout}
            onChange={(event) => props.onOffset(Number(event.target.value))}
          />
          <button type="button" aria-label="One hour later" onClick={() => props.onOffset(Math.min(8, props.offsetHours + 1))}>
            +1h
          </button>
        </div>
        <p className="departure-readout">{props.readout}</p>
        {props.offsetNote && <p className="departure-note">{props.offsetNote}</p>}
      </div>

      {props.recent.length > 0 && (
        <div className="recent">
          <p>Recent</p>
          <div className="chips">
            {props.recent.map((trip) => (
              <button type="button" key={`${trip.savedAt}-${tripLabel(trip)}`} onClick={() => props.onRecent(trip)}>
                {tripLabel(trip)}
              </button>
            ))}
          </div>
        </div>
      )}

      {props.stale && <p className="stale">Places changed. Plan again to update the map.</p>}

      {props.error && (
        <p className="form-error" role="alert">
          {props.error}
        </p>
      )}
      {props.phase && (
        <p className="phase" role="status">
          {props.phase}
        </p>
      )}

      <button className="plan" type="submit" disabled={props.planning}>
        {props.planning ? props.phase || "Planning…" : props.hasTrip ? "Update route" : "Plan the drive"}
      </button>
    </form>
  );
}
