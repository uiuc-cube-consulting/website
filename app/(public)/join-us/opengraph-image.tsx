import { FALL_RECRUITMENT, PAGE_HEROES } from "@/lib/content";
import { OG_CONTENT_TYPE, OG_SIZE, renderCard } from "@/lib/og/card";
import { applicationsOpen } from "@/lib/recruitment-window";

export const alt = `Join CUBE Consulting: ${FALL_RECRUITMENT.semester} recruitment`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
// Re-rendered hourly, so the "Applications open" badge goes away on its own
// once the deadline in lib/content.ts passes.
export const revalidate = 3600;

export default function Image() {
  return renderCard({
    eyebrow: `${FALL_RECRUITMENT.semester} Recruitment`,
    title: PAGE_HEROES.joinUs.title,
    subtitle: PAGE_HEROES.joinUs.blurb,
    badge: applicationsOpen() ? `Applications open · due ${FALL_RECRUITMENT.appsDue}` : undefined,
  });
}
