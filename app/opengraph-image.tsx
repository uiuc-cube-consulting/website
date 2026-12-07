import { SITE } from "@/lib/content";
import { OG_CONTENT_TYPE, OG_SIZE, renderCard } from "@/lib/og/card";

// The default share image for every page without its own.
export const alt = `${SITE.name}: ${SITE.tagline}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderCard({ eyebrow: "Student consulting at UIUC", title: SITE.name, subtitle: SITE.tagline });
}
