"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { UseEmblaCarouselType } from "embla-carousel-react";

type EmblaApi = UseEmblaCarouselType[1];

const PREV = 1;
const NEXT = 2;

/**
 * Whether an Embla carousel can scroll back or forward, kept in sync with its
 * `select` and `reInit` events. Subscribing through useSyncExternalStore means
 * the listeners are removed with `off` whenever the carousel changes or the
 * component unmounts, so they can't pile up.
 */
export function useEmblaScrollButtons(embla: EmblaApi) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!embla) return () => {};
      embla.on("select", onChange);
      embla.on("reInit", onChange);
      return () => {
        embla.off("select", onChange);
        embla.off("reInit", onChange);
      };
    },
    [embla],
  );

  // A number, so React can compare snapshots by value.
  const getSnapshot = useCallback(
    () => (embla ? (embla.canScrollPrev() ? PREV : 0) | (embla.canScrollNext() ? NEXT : 0) : 0),
    [embla],
  );

  const state = useSyncExternalStore(subscribe, getSnapshot, () => 0);
  return { canPrev: (state & PREV) !== 0, canNext: (state & NEXT) !== 0 };
}
