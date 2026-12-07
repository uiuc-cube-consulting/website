import { PAGE_HEROES } from "@/lib/content";
import { OG_CONTENT_TYPE, OG_SIZE, renderCard } from "@/lib/og/card";

export const alt = `CUBE Consulting: ${PAGE_HEROES.services.title}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderCard({
    eyebrow: PAGE_HEROES.services.eyebrow,
    title: PAGE_HEROES.services.title,
    subtitle: PAGE_HEROES.services.blurb,
  });
}
