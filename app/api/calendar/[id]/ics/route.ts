import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { fetchEvent } from "@/lib/calendar";
import { icsFilename, isEventId, toIcs } from "@/lib/calendar-links";

// Members-only: one club event as an .ics file ("Add to calendar → Apple /
// other"). Same gate as /api/calendar: any signed-in member.

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  if (!isEventId(id)) return NextResponse.json({ error: "Event not found." }, { status: 404 });

  const result = await fetchEvent(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  return new NextResponse(toIcs(result.event), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${icsFilename(result.event.title)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
