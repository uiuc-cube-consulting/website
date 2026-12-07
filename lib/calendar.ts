// Server-only Google Calendar reader. Imports `googleapis` — never import from
// client code.
//
// Why we fetch server-side instead of embedding Google's iframe:
//
//   The iframe renders with the VIEWER's Google session inside a third-party
//   frame. For a calendar that is not public, that fails in two ways nobody can
//   fix from our side — the embed loads account index 0, so a member whose
//   university account is not their first Google account sees nothing; and
//   Safari (plus Chrome, increasingly) blocks third-party cookies, so the frame
//   cannot see their Google session at all and falls back to showing only public
//   events. Both render as an EMPTY calendar with no error, while the same
//   person sees a full month on calendar.google.com.
//
//   Reading it here with the service account removes the viewer's browser from
//   the problem entirely. The calendar stays private, and the portal's own
//   sign-in becomes the real gate.
//
// Setup (both required, and both fail loudly below if missed):
//   1. Enable the Google Calendar API in the cube-project-496921 GCP project.
//   2. Share the calendar with the service account's client_email, "See all
//      event details".

import { google } from "googleapis";
import { normalizeEvent, normalizeEvents, type CalendarEvent, type RawEvent } from "./calendar-format";

const SCOPES = ["https://www.googleapis.com/auth/calendar.readonly"];

/** Default calendar, overridable per call. */
export function defaultCalendarId(): string {
  return (process.env.CALENDAR_ID || "").trim();
}

function client() {
  const saJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!saJson) return null;
  try {
    const creds = JSON.parse(saJson);
    const auth = new google.auth.JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: SCOPES,
    });
    return google.calendar({ version: "v3", auth });
  } catch {
    return null;
  }
}

export type CalendarResult =
  | { ok: true; events: CalendarEvent[] }
  | { ok: false; error: string; hint?: string };

export type FetchOptions = {
  calendarId?: string;
  /** How far ahead to look. Ignored when `from`/`to` are given. */
  days?: number;
  maxResults?: number;
  /** Injectable for tests. */
  now?: Date;
  /**
   * An explicit window, for the month grid.
   *
   * The default window starts at `now`, which is right for an upcoming-events
   * list and wrong for a calendar: opening the grid on the 20th would blank out
   * the first three weeks of the month you are looking at. Passing `from`
   * overrides that, and is the only way to see a day that has already happened.
   */
  from?: Date;
  to?: Date;
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const eventCache = new Map<string, { expiresAt: number; promise: Promise<CalendarResult> }>();

/**
 * The cache is intentionally process-local; each serverless instance has its
 * own cache. Keep the in-flight request too so simultaneous portal visits share
 * one Google call. Only successful results remain cached.
 */
function cachedEvents(key: string, load: () => Promise<CalendarResult>): Promise<CalendarResult> {
  const now = Date.now();
  const cached = eventCache.get(key);
  if (cached && cached.expiresAt > now) return cached.promise;

  // Sweep expired entries here rather than only on a repeat of the same key:
  // a key that is never asked for again (last month's grid, an old upcoming
  // window) would otherwise stay in memory for the life of the instance.
  for (const [k, entry] of eventCache) {
    if (entry.expiresAt <= now) eventCache.delete(k);
  }

  const promise = load().then((result) => {
    if (!result.ok && eventCache.get(key)?.promise === promise) eventCache.delete(key);
    return result;
  }, (error) => {
    if (eventCache.get(key)?.promise === promise) eventCache.delete(key);
    throw error;
  });
  eventCache.set(key, { expiresAt: now + CACHE_TTL_MS, promise });
  return promise;
}

/**
 * Upcoming events, soonest first.
 *
 * `singleEvents` expands recurring series into individual instances, which is
 * what a member wants to see — without it a weekly GBM returns as one row with a
 * recurrence rule we would have to expand ourselves.
 */
export async function fetchUpcomingEvents(opts: FetchOptions = {}): Promise<CalendarResult> {
  const cal = client();
  if (!cal) {
    return {
      ok: false,
      error: "Calendar is not configured.",
      hint: "Set GOOGLE_SERVICE_ACCOUNT_JSON.",
    };
  }
  const calendarId = (opts.calendarId || defaultCalendarId()).trim();
  if (!calendarId) {
    return {
      ok: false,
      error: "No calendar configured.",
      hint: "Set CALENDAR_ID to the calendar's address (e.g. cubeuiuc@gmail.com).",
    };
  }

  const now = opts.now ?? new Date();
  // "From now" is rounded down to the cache window. Left exact to the
  // millisecond, every upcoming-list request would get its own cache key and
  // the cache would never hit. Google matches events that END after timeMin, so
  // the only cost is that an event which finished in the last five minutes
  // may still be listed.
  const timeMin = opts.from ?? new Date(Math.floor(now.getTime() / CACHE_TTL_MS) * CACHE_TTL_MS);
  const timeMax = opts.to ?? (() => {
    const horizon = new Date(timeMin);
    horizon.setDate(horizon.getDate() + (opts.days ?? 120));
    return horizon;
  })();

  const request = {
    calendarId,
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: true,
    orderBy: "startTime" as const,
    maxResults: opts.maxResults ?? 50,
  };
  const cacheKey = JSON.stringify([request.calendarId, request.timeMin, request.timeMax, request.maxResults]);

  return cachedEvents(cacheKey, async () => {
    try {
      const res = await cal.events.list(request);
      return { ok: true, events: normalizeEvents((res.data.items ?? []) as RawEvent[]) };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);

      // The two setup mistakes produce opaque Google errors. Name them, because
      // "Not Found" on a calendar that plainly exists is genuinely baffling.
      if (/has not been used in project|is disabled/i.test(msg)) {
        return {
          ok: false,
          error: "The Google Calendar API is not enabled for this project.",
          hint: "Enable it in Google Cloud → cube-project-496921 → APIs & Services → Library.",
        };
      }
      if (/not ?found|404/i.test(msg)) {
        return {
          ok: false,
          error: `The service account cannot see "${calendarId}".`,
          hint: "Share the calendar with the service account's client_email as \"See all event details\".",
        };
      }
      if (/forbidden|403|insufficient/i.test(msg)) {
        return {
          ok: false,
          error: "The service account is not allowed to read this calendar.",
          hint: "Re-share it with \"See all event details\" rather than \"See only free/busy\".",
        };
      }
      return { ok: false, error: msg };
    }
  });
}

export type SingleEventResult =
  | { ok: true; event: CalendarEvent }
  | { ok: false; status: 404 | 503; error: string };

/**
 * One event by id, for the "Add to calendar" .ics download. Only events on the
 * club calendar can be read, so an id can't be used to reach anything else.
 * Cancelled events count as not found.
 */
export async function fetchEvent(eventId: string, opts: { calendarId?: string } = {}): Promise<SingleEventResult> {
  const cal = client();
  const calendarId = (opts.calendarId || defaultCalendarId()).trim();
  if (!cal || !calendarId) return { ok: false, status: 503, error: "Calendar is not configured." };
  try {
    const res = await cal.events.get({ calendarId, eventId });
    const event = normalizeEvent(res.data as RawEvent);
    return event ? { ok: true, event } : { ok: false, status: 404, error: "Event not found." };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/not ?found|404|410|deleted/i.test(msg)) return { ok: false, status: 404, error: "Event not found." };
    return { ok: false, status: 503, error: "Couldn't read the calendar." };
  }
}
