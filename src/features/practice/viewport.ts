import { useLayoutEffect, useRef } from "react";

// The keyboard may reduce only the visual viewport. Reserve space after
// practice so even the last blank can scroll clear of the sticky feedback.
function fitFeedback(footer: HTMLElement, practice: HTMLElement) {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const height = viewport?.height ?? window.innerHeight;
  const zoom = footer.currentCSSZoom || 1;
  const inset =
    viewport?.scale === 1 ? Math.max(0, window.innerHeight - height - top) : 0;
  footer.style.bottom = inset / zoom + "px";
  footer.style.maxHeight = Math.floor((height * 0.45) / zoom) + "px";
  practice.style.marginBottom = inset / zoom + "px";
  return {
    top,
    // The sticky footer can move up as we scroll its container into view.
    bottom: Math.min(
      top + height,
      window.innerHeight - inset - footer.getBoundingClientRect().height,
    ),
  };
}

function revealField(input: Element, top: number, bottom: number) {
  const field = input.getBoundingClientRect();
  if (!field.height) return;
  const group = input.closest("[data-blank]")?.getBoundingClientRect() ?? field;
  const rect = group.height + 16 < bottom - top ? group : field;
  if (rect.bottom + 8 > bottom) window.scrollBy(0, rect.bottom + 8 - bottom);
  else if (rect.top < top + 8) window.scrollBy(0, rect.top - top - 8);
}

function adjust(footer: HTMLElement) {
  const practice = footer.parentElement;
  if (!practice) return;
  const { top, bottom } = fitFeedback(footer, practice);
  const field = document.activeElement;
  if (field?.matches("[data-item]") && practice.contains(field))
    revealField(field, top, bottom);
}

export function usePracticeViewport(incorrect: boolean) {
  const bar = useRef<HTMLElement>(null);
  // The error can add a row to the sticky footer. Move the field in the
  // same commit so it remains visible even before ResizeObserver runs.
  useLayoutEffect(() => {
    if (incorrect && bar.current) adjust(bar.current);
  }, [incorrect]);
  useLayoutEffect(() => {
    const footer = bar.current;
    const practice = footer?.parentElement;
    if (!footer || !practice) return;
    const viewport = window.visualViewport;
    // Check again after the browser scrolls on focus and the navigation code
    // centers a field. A multiline answer can also grow without changing focus.
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => adjust(footer));
    };
    const observer = window.ResizeObserver && new ResizeObserver(schedule);
    const trackFocus = () => {
      observer?.disconnect();
      observer?.observe(footer);
      observer?.observe(practice);
      const field = document.activeElement;
      if (field && practice.contains(field)) observer?.observe(field);
      schedule();
    };
    trackFocus();
    practice.addEventListener("focusin", trackFocus);
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      practice.removeEventListener("focusin", trackFocus);
      practice.style.marginBottom = "";
    };
  }, []);
  return bar;
}
