function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Parses "HH:mm" (24h, also tolerant of one-digit hour) into minutes. */
export function timeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Minutes since midnight → "HH:mm". */
export function minutesToTime(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(normalized / 60))}:${pad2(normalized % 60)}`;
}

/** Formats "HH:mm" as a 12-hour clock label, e.g. "21:30" → "9:30 PM". */
export function formatTime12h(value: string): string {
  const minutes = timeToMinutes(value);
  if (minutes === null) return "";
  const hours24 = Math.floor(minutes / 60);
  const minutesPart = minutes % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${pad2(minutesPart)} ${suffix}`;
}

/**
 * Parses a typed time into canonical "HH:mm" (24h) or null when invalid.
 * Accepts "930pm", "9:30pm", "21:30", "9 pm", "23:59", "9.30pm", "9 p.m.".
 */
export function parseTimeInput(input: string): string | null {
  if (!input) return null;
  // Drop periods ("p.m." / "9.30") and collapse whitespace.
  const normalized = input.trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  if (!normalized) return null;

  let rest = normalized;
  let meridiem: "am" | "pm" | null = null;
  const meridiemMatch = /^(.*?)\s*(am|pm)$/.exec(normalized);
  if (meridiemMatch) {
    rest = meridiemMatch[1].trim();
    meridiem = meridiemMatch[2] as "am" | "pm";
  }
  if (!rest) return null;

  let hours: number;
  let minutes: number;

  const colonMatch = /^(\d{1,2}):(\d{2})$/.exec(rest);
  if (colonMatch) {
    hours = Number(colonMatch[1]);
    minutes = Number(colonMatch[2]);
  } else if (/^\d{1,4}$/.test(rest)) {
    if (rest.length <= 2) {
      hours = Number(rest);
      minutes = 0;
    } else {
      hours = Number(rest.slice(0, rest.length - 2));
      minutes = Number(rest.slice(-2));
    }
  } else {
    return null;
  }

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (minutes < 0 || minutes > 59) return null;

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (meridiem === "pm" ? 12 : 0);
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return `${pad2(hours)}:${pad2(minutes)}`;
}
