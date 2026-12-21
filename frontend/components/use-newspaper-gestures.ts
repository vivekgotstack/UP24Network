import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function useNewspaperGestures(page: number, turn: (number: number) => void) {
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<Point | null>(null);
  const lastTap = useRef<{ point: Point; time: number } | null>(null);
  const pinch = useRef<{ span: number; scale: number; anchor: Point } | null>(null);
  const scroll = useRef<Point | null>(null);

  function cancel() {
    pointers.current.clear();
    start.current = pinch.current = lastTap.current = null;
  }

  useLayoutEffect(() => {
    cancel();
    const view = stage.current;
    // Keep native one-finger scrolling, but handle two fingers inside the paper.
    function interceptPinch(event: TouchEvent) {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    }
    view?.addEventListener('touchmove', interceptPinch, { passive: false });
    return () => view?.removeEventListener('touchmove', interceptPinch);
  }, [page]);

  useLayoutEffect(() => {
    if (scroll.current) {
      stage.current?.scrollTo(scroll.current.x, scroll.current.y);
      scroll.current = null;
    }
  }, [zoom]);

  // Track the point on the printed page, so the article stays under the fingers.
  function anchorAt(view: HTMLDivElement, point: Point) {
    const image = view.querySelector('img')!;
    return {
      x: (view.scrollLeft + point.x - image.offsetLeft) / zoom,
      y: (view.scrollTop + point.y - image.offsetTop) / zoom,
    };
  }

  function resize(value: number, center?: Point, anchor?: Point) {
    const view = stage.current;
    if (!view) return;
    const scale = Math.max(1, Math.min(6, Math.round(value * 100) / 100));
    const focus = center ?? { x: view.clientWidth / 2, y: view.clientHeight / 2 };
    const origin = anchor ?? anchorAt(view, focus);
    const image = view.querySelector('img')!;
    const x = origin.x * scale + image.offsetLeft - focus.x;
    const y = origin.y * scale + image.offsetTop - focus.y;
    if (scale === zoom) view.scrollTo(x, y);
    else {
      scroll.current = { x, y };
      setZoom(scale);
    }
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const view = event.currentTarget;
    view.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, point(event));
    const [a, b] = pointers.current.values();
    if (!b) start.current = a;
    else {
      start.current = lastTap.current = null;
      pinch.current = { span: Math.max(1, distance(a, b)), scale: zoom, anchor: anchorAt(view, midpoint(a, b)) };
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const current = point(event);
    pointers.current.set(event.pointerId, current);
    const [a, b] = pointers.current.values();
    if (pinch.current && b) {
      const { scale, span, anchor } = pinch.current;
      resize(scale * distance(a, b) / span, midpoint(a, b), anchor);
    } else if (zoom > 1 && event.pointerType === 'mouse') {
      event.currentTarget.scrollBy(previous.x - current.x, previous.y - current.y);
    }
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (pinch.current) return cancel();
    const from = start.current;
    start.current = null;
    if (!from) return;
    const to = point(event);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const tap = lastTap.current;
    lastTap.current = null;
    if (distance(from, to) < 10) {
      if (tap && event.timeStamp - tap.time < 320 && distance(tap.point, to) < 32)
        resize(zoom === 1 ? 2.5 : 1, to);
      else lastTap.current = { point: to, time: event.timeStamp };
    } else if (zoom === 1 && Math.abs(dx) > Math.max(44, Math.abs(dy) * 1.5)) {
      turn(page + (dx < 0 ? 1 : -1));
    }
  }

  return { stage, zoom, resize, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancel } };
}
