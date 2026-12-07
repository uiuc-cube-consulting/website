import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { fetchUpcomingEvents } from "@/lib/calendar";
import { isGeneralMeeting, semesterEnd, toIcsCalendar } from "@/lib/calendar-links";

// Members-only: every upcoming general meeting this semester in one .ics, so a
// member can add the whole series at once ("Add all GMs").
//
//   GET /api/calendar/ics?set=gms

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (req.nextUrl.searchParams.get("set") !== "gms") {
    return NextResponse.json({ error: "Unknown set." }, { status: 400 });
  }

  const now = new Date();
  // Rounded to five minutes, matching the calendar cache window, so repeat
  // downloads share one Google call.
  const from = new Date(Math.floor(now.getTime() / 300_000) * 300_000);
  const result = await fetchUpcomingEvents({ from, to: semesterEnd(now), maxResults: 250 });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 503 });

  const gms = result.events.filter(isGeneralMeeting);
  return new NextResponse(toIcsCalendar(gms, { now, name: "CUBE general meetings" }), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="CUBE general meetings.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
