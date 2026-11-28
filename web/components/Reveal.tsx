"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Fades in [data-reveal] blocks as they scroll into view. The server sends them visible,
 * and only blocks still below the screen are hidden, so nothing depends on this running.
 */
export function Reveal() {
  const path = usePathname();
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const waiting = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"))
      .filter((el) => el.getBoundingClientRect().top > window.innerHeight);
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.remove("reveal-wait");
        observer.unobserve(e.target);
      }
    });
    waiting.forEach((el) => { el.classList.add("reveal-wait"); observer.observe(el); });
    return () => { observer.disconnect(); waiting.forEach((el) => el.classList.remove("reveal-wait")); };
  }, [path]);
  return null;
}
