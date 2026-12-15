export const HOME_TZ = "America/Detroit";

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
};

export function partsInZone(date: Date, timeZone: string): ZonedParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
  });
  const bag: Record<string, string> = {};
  for (const part of dtf.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
    weekday: bag.weekday ?? "",
  };
}

/** Offset such that utc + offset = wall clock interpreted as UTC. */
export function zoneOffsetMs(date: Date, timeZone: string): number {
  const p = partsInZone(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - date.getTime();
}

export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  let t = utcGuess;
  for (let i = 0; i < 3; i++) t = utcGuess - zoneOffsetMs(new Date(t), timeZone);
  return new Date(t);
}

export function zonedTimeToUtcFromFields(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (!year || !month || !day || Number.isNaN(hour) || Number.isNaN(minute)) {
    throw new Error("Enter a departure date and time.");
  }
  return zonedTimeToUtc(year, month, day, hour, minute, timeZone);
}

export function fieldsFromUtc(ms: number, timeZone: string): { date: string; time: string } {
  const p = partsInZone(new Date(ms), timeZone);
  const date = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  const time = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  return { date, time };
}

export function zoneAbbrev(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    timeZoneName: "short",
  }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

export function formatClock(date: Date, timeZone: string, withZone = true): string {
  const p = partsInZone(date, timeZone);
  const suffix = p.hour >= 12 ? "PM" : "AM";
  let hour = p.hour % 12;
  if (hour === 0) hour = 12;
  const minute = String(p.minute).padStart(2, "0");
  const clock = `${hour}:${minute} ${suffix}`;
  return withZone ? `${clock} ${zoneAbbrev(date, timeZone)}` : clock;
}

/** Nearest hour, for the one-line summary ("around 3 PM"). */
export function formatAround(date: Date, timeZone: string): string {
  const p = partsInZone(date, timeZone);
  let hour = p.hour;
  if (p.minute >= 30) hour = (hour + 1) % 24;
  const suffix = hour >= 12 ? "PM" : "AM";
  let h12 = hour % 12;
  if (h12 === 0) h12 = 12;
  return `${h12} ${suffix}`;
}

export function formatDay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatLongWhen(date: Date, timeZone: string): string {
  return `${formatDay(date, timeZone)} · ${formatClock(date, timeZone)}`;
}

/** If the saved instant has passed, use the next occurrence of that clock time. */
export function nextFutureFields(ms: number, timeZone: string, now = Date.now()): { date: string; time: string } {
  if (ms > now + 60_000) return fieldsFromUtc(ms, timeZone);
  const clock = fieldsFromUtc(ms, timeZone).time;
  const today = fieldsFromUtc(now, timeZone).date;
  let instant = zonedTimeToUtcFromFields(today, clock, timeZone).getTime();
  if (instant < now + 60_000) {
    const tomorrow = fieldsFromUtc(now + 24 * 3600_000, timeZone).date;
    instant = zonedTimeToUtcFromFields(tomorrow, clock, timeZone).getTime();
  }
  return fieldsFromUtc(instant, timeZone);
}

export const DEPARTURE_WINDOW_DAYS = 14;

export type DayOption = {
  date: string;
  weekday: string;
  day: number;
  month: string;
  label: string;
  isToday: boolean;
  isTomorrow: boolean;
};

function addCalendarDays(date: string, days: number, timeZone: string): string {
  const noon = zonedTimeToUtcFromFields(date, "12:00", timeZone);
  const shifted = new Date(noon.getTime() + days * 86_400_000);
  // Nudge past DST edges toward midday so the calendar day is stable.
  return fieldsFromUtc(shifted.getTime(), timeZone).date;
}

/** Next 14 calendar days in the departure time zone, including today. */
export function departureDayOptions(timeZone: string, now = Date.now()): DayOption[] {
  const today = fieldsFromUtc(now, timeZone).date;
  const options: DayOption[] = [];
  let date = today;
  for (let i = 0; i < DEPARTURE_WINDOW_DAYS; i++) {
    const noon = zonedTimeToUtcFromFields(date, "12:00", timeZone);
    const parts = partsInZone(noon, timeZone);
    const month = new Intl.DateTimeFormat("en-US", { timeZone, month: "short" }).format(noon);
    const isToday = i === 0;
    const isTomorrow = i === 1;
    options.push({
      date,
      weekday: parts.weekday,
      day: parts.day,
      month,
      label: isToday ? "Today" : isTomorrow ? "Tomorrow" : `${parts.weekday} ${month} ${parts.day}`,
      isToday,
      isTomorrow,
    });
    date = addCalendarDays(date, 1, timeZone);
  }
  return options;
}

export function departureWindowBounds(timeZone: string, now = Date.now()): { min: string; max: string } {
  const days = departureDayOptions(timeZone, now);
  return {
    min: days[0]?.date ?? fieldsFromUtc(now, timeZone).date,
    max: days[days.length - 1]?.date ?? fieldsFromUtc(now, timeZone).date,
  };
}

export function clampDepartureDate(date: string, timeZone: string, now = Date.now()): string {
  const { min, max } = departureWindowBounds(timeZone, now);
  if (date < min) return min;
  if (date > max) return max;
  return date;
}
