import { CURRENT_TERM, PAGE_HEROES } from "@/lib/content";
import { OG_CONTENT_TYPE, OG_SIZE, renderCard } from "@/lib/og/card";

export const alt = `CUBE Consulting: ${PAGE_HEROES.projects.title}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderCard({
    eyebrow: CURRENT_TERM,
    title: PAGE_HEROES.projects.title,
    subtitle: PAGE_HEROES.projects.blurb,
  });
}
