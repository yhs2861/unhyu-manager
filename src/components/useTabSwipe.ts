import { useRef, useState, useEffect, type PointerEvent, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { mainTabPaths, swipeTabDestination } from '../utils/tabSwipe';

type Gesture = { pointer: number; x: number; y: number; time: number; path: string; width: number; horizontal: boolean };
export type SwipePreview = { path: string; direction: 'left' | 'right' };

function excludedTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return true;
  if (target.closest('input,select,textarea,[contenteditable],dialog,[role="dialog"],[data-no-tab-swipe],.bottom-navigation,.work-record-actions,.settings-message-overlay,.snackbar')) return true;
  for (let node: Element | null = target; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && node.scrollWidth > node.clientWidth + 2) return true;
    if (node.classList.contains('app-layout')) break;
  }
  return false;
}

export function useTabSwipe(path: string, enabled: boolean) {
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const timer = useRef<number>();
  const settling = useRef(false);
  const suppressClickUntil = useRef(0);
  const previewRef = useRef<SwipePreview | null>(null);
  const [preview, setPreview] = useState<SwipePreview | null>(null);
  const active = enabled && mainTabPaths.some(tab => tab === path);

  const clearMotion = () => {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined; settling.current = false; gesture.current = null;
    root.current?.classList.remove('tab-swipe-settling');
    root.current?.style.removeProperty('--tab-drag-x');
    root.current?.style.removeProperty('--tab-slide-width');
    previewRef.current = null;
  };

  useEffect(() => {
    clearMotion(); setPreview(null);
    return () => clearMotion();
  }, [path]);

  const setNeighbor = (next: SwipePreview | null) => {
    if (previewRef.current?.path === next?.path && previewRef.current?.direction === next?.direction) return;
    previewRef.current = next;
    // Only build the adjacent page when the drag becomes horizontal; each
    // later pointer movement changes a composited CSS transform, not React state.
    flushSync(() => setPreview(next));
  };

  const setOffset = (offset: number, width: number) => {
    const el = root.current;
    if (!el) return;
    el.style.setProperty('--tab-drag-x', `${offset}px`);
    el.style.setProperty('--tab-slide-width', `${width}px`);
  };

  const settle = (next: string | undefined, dx: number, width: number) => {
    const el = root.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finish = () => {
      const destination = next;
      clearMotion();
      flushSync(() => {
        setPreview(null);
        if (destination) navigate(destination);
      });
      if (destination) window.scrollTo({top:0, behavior:'auto'});
    };
    if (!previewRef.current || reduced) { finish(); return; }
    settling.current = true;
    el.classList.add('tab-swipe-settling');
    // Commit the current interactive position before starting both panels'
    // equal-distance slide. No remount or jump occurs until they finish.
    void el.getBoundingClientRect();
    setOffset(next ? (dx < 0 ? -width : width) : 0, width);
    timer.current = window.setTimeout(finish, 310);
  };

  const cancel = () => {
    const start = gesture.current;
    gesture.current = null;
    if (start && previewRef.current) settle(undefined, 0, start.width);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (settling.current) return;
    if (!active || event.pointerType === 'mouse' || !event.isPrimary ||
      excludedTarget(event.target) || event.clientX < 22 || event.clientX > window.innerWidth - 22) {
      cancel(); return;
    }
    suppressClickUntil.current = 0;
    const width = Math.min(window.innerWidth, 480);
    gesture.current = { pointer:event.pointerId,x:event.clientX,y:event.clientY,time:performance.now(),path,width,horizontal:false };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || event.pointerId !== start.pointer || settling.current) return;
    const dx = event.clientX-start.x, dy = event.clientY-start.y;
    if (!start.horizontal) {
      if (Math.abs(dy)>18 && Math.abs(dy)>Math.abs(dx)*1.15) { cancel(); return; }
      if (Math.abs(dx)<9 || Math.abs(dx)<Math.abs(dy)*1.45) return;
      start.horizontal=true;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const index = mainTabPaths.findIndex(tab=>tab===path);
    const candidate = mainTabPaths[index+(dx<0?1:-1)];
    if (!candidate) { setOffset(0,start.width); setNeighbor(null); return; }
    const direction = dx<0?'left':'right';
    setNeighbor({path:candidate,direction});
    setOffset(Math.max(-start.width,Math.min(start.width,dx)),start.width);
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    gesture.current = null;
    if (!start || start.path !== path || event.pointerId !== start.pointer || settling.current) return;
    const dx=event.clientX-start.x;
    const next=swipeTabDestination(path,start,{x:event.clientX,y:event.clientY},performance.now()-start.time,window.innerWidth);
    if (start.horizontal || next) suppressClickUntil.current=performance.now()+420;
    if (!next) { settle(undefined,dx,start.width); return; }
    if (event.currentTarget.querySelector(':scope > .app-shell[data-swipe-dirty="true"]') &&
        !window.confirm('저장하지 않은 변경사항이 있습니다. 화면을 이동하면 입력한 내용이 사라집니다. 이동할까요?')) {
      settle(undefined,dx,start.width); return;
    }
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setNeighbor({path:next,direction:dx<0?'left':'right'});
      setOffset(Math.max(-start.width,Math.min(start.width,dx)),start.width);
    }
    settle(next,dx,start.width);
  };

  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!settling.current && (performance.now()>=suppressClickUntil.current || event.detail===0)) return;
    suppressClickUntil.current=0;
    event.preventDefault();event.stopPropagation();
  };

  return {
    preview,
    swipeProps: {
      ref:root,
      className:`app-layout${active?' tab-swipe-enabled':''}${preview?' tab-swipe-paging':''}`,
      onPointerDown,onPointerMove,onPointerUp,onPointerCancel:cancel,onClickCapture,
    },
  };
}
