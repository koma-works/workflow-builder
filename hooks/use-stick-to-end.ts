"use client";

import { useEffect, useState } from "react";

/** Keeps the end of the chat in view, unless the person scrolled up to read */
export function useStickToEnd(
  scrollRef: React.RefObject<HTMLElement | null>,
  endRef: React.RefObject<HTMLElement | null>,
  content: unknown,
  status: unknown
) {
  const [isAtEnd, setIsAtEnd] = useState(true);

  useEffect(() => {
    const end = endRef.current;
    if (!end) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsAtEnd(entry.isIntersecting),
      { root: scrollRef.current, rootMargin: "0px 0px 120px 0px" }
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [scrollRef, endRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only content and status scroll
  useEffect(() => {
    if (isAtEnd) {
      endRef.current?.scrollIntoView({ block: "end" });
    }
  }, [content, status]);
}
