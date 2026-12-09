import { RefObject, useContext, useLayoutEffect, useRef } from 'preact/compat';
import { DndManagerContext } from 'src/dnd/components/context';
import { Coordinates } from 'src/dnd/types';
import { rafThrottle, removeStyle, setStyle, transitions } from 'src/dnd/util/animation';

import {
  MasonryTracks,
  findMasonryInsertion,
  getMasonryDropIndex,
  getMasonryInsertionSlots,
  getMasonryPreviewOrder,
  positionMasonryLanes,
} from './masonryLayout';

export interface MasonryDragLayout {
  start(source: HTMLElement): void;
  preview(
    pointer?: Coordinates,
    offsetY?: number,
    release?: boolean
  ): { index: number; destination: Coordinates } | undefined;
  canCommitDrop(): boolean;
  clear(animate?: boolean): void;
}

export function useMasonryLayout(
  ref: RefObject<HTMLDivElement>,
  enabled: boolean,
  laneWidth?: number
) {
  const dnd = useContext(DndManagerContext);
  const dragLayout = useRef<MasonryDragLayout>();

  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    if (!enabled) {
      dnd?.emitter.emit('scrollResize');
      dnd?.refreshHitboxes();
      return;
    }

    const win = container.win;
    const scroller = container.parentElement;
    const lanes = new Set<HTMLElement>();
    const shifted = new Set<HTMLElement>();
    let tracks: MasonryTracks;
    let orderedLanes: HTMLElement[];
    let heights: number[];
    let base: ReturnType<typeof positionMasonryLanes>;
    let rtl: boolean;
    let source: HTMLElement;
    let insertionIndex: number;
    let dropPosition: Coordinates;
    let previewHeight: number;
    let slots: ReturnType<typeof getMasonryInsertionSlots>;
    let releasedLanes: Array<{ element: HTMLElement; index: number }>;

    const setSlots = () => {
      const index = orderedLanes?.indexOf(source) ?? -1;
      slots = index < 0 ? undefined : getMasonryInsertionSlots(heights, index, tracks);
    };

    const setHeight = (height: number) => {
      const value = `${height}px`;
      if (container.style.getPropertyValue('--masonry-height') !== value) {
        setStyle(container, '--masonry-height', value);
        dnd?.emitter.emit('scrollResize');
      }
    };

    const resetShift = (lane: HTMLElement, animate: boolean) => {
      setStyle(lane, 'transition', animate ? transitions.outOfTheWay : transitions.none);
      removeStyle(lane, 'transform');
      shifted.delete(lane);
    };

    const renderPreview = () => {
      dropPosition = undefined;
      const sourceIndex = orderedLanes.indexOf(source);
      if (sourceIndex < 0 || insertionIndex === undefined) {
        shifted.forEach((lane) => resetShift(lane, true));
        delete container.dataset.masonryPreview;
        setHeight(base.height);
        return;
      }

      const order = getMasonryPreviewOrder(
        heights.map((_, index) => index),
        sourceIndex,
        insertionIndex
      );
      const preview = positionMasonryLanes(
        order.map((index) => heights[index]),
        tracks
      );
      order.forEach((originalIndex, index) => {
        const position = preview.positions[index];
        if (originalIndex === sourceIndex) {
          dropPosition = position;
          return;
        }

        // Move the visible lane inside its wrapper so its hitbox stays in the base layout.
        const lane = orderedLanes[originalIndex].firstElementChild as HTMLElement;
        const original = base.positions[originalIndex];
        const x = (position.x - original.x) * (rtl ? -1 : 1);
        const y = position.y - original.y;
        if (x || y) {
          setStyle(lane, 'transition', transitions.outOfTheWay);
          setStyle(lane, 'transform', `translate3d(${x}px, ${y}px, 0)`);
          shifted.add(lane);
        } else if (shifted.has(lane)) {
          resetShift(lane, true);
        }
      });
      previewHeight = preview.height;
      setStyle(container, '--masonry-preview-x', `${dropPosition.x}px`);
      setStyle(container, '--masonry-preview-y', `${dropPosition.y}px`);
      setStyle(container, '--masonry-preview-height', `${heights[sourceIndex]}px`);
      container.dataset.masonryPreview = '';
      setHeight(Math.max(base.height, previewHeight));
    };

    const layout = () => {
      const style = win.getComputedStyle(container);
      const gap = parseFloat(style.columnGap);
      const start = parseFloat(style.paddingInlineStart);
      const top = parseFloat(style.paddingBlockStart);
      const end = parseFloat(style.paddingBlockEnd);
      const width = container.clientWidth - start - parseFloat(style.paddingInlineEnd);
      if (width <= 0) return;

      const minimum =
        laneWidth > 0 ? laneWidth : parseFloat(style.getPropertyValue('--lane-width'));
      const count = Math.max(1, Math.floor((width + gap) / (minimum + gap)));
      const slotWidth = (width - (count - 1) * gap) / count;
      tracks = { count, width: slotWidth, gap, start, top, bottom: end };
      rtl = style.direction === 'rtl';
      setStyle(container, '--masonry-lane-width', `${slotWidth}px`);

      orderedLanes = Array.from(container.children) as HTMLElement[];
      heights = orderedLanes.map((lane) => lane.getBoundingClientRect().height);
      base = positionMasonryLanes(heights, tracks);
      setSlots();
      orderedLanes.forEach((lane, index) => {
        const { x, y } = base.positions[index];
        setStyle(lane, '--masonry-lane-x', `${x}px`);
        setStyle(lane, '--masonry-lane-y', `${y}px`);
      });
      renderPreview();
      dnd?.refreshHitboxes();
    };

    const clear = (animate = true) => {
      if (!source) return;
      removeStyle(source, 'visibility');
      source = undefined;
      slots = undefined;
      releasedLanes = undefined;
      insertionIndex = undefined;
      dropPosition = undefined;
      delete container.dataset.masonryPreview;
      shifted.forEach((lane) => resetShift(lane, animate));
      if (animate) setHeight(base.height);
      else layout();
    };

    dragLayout.current = {
      start(lane) {
        if (!orderedLanes?.includes(lane)) return;
        clear(false);
        source = lane;
        setSlots();
        setStyle(source, 'visibility', 'hidden');
      },
      preview(pointer, offsetY = 0, release = false) {
        if (!slots) return;
        const viewport = scroller.getBoundingClientRect();
        const rect = container.getBoundingClientRect();
        const left = rect.left + container.clientLeft;
        const inline =
          pointer && (rtl ? left + container.clientWidth - pointer.x : pointer.x - left);
        const top = rect.top + container.clientTop;
        const vertical = pointer && pointer.y - top;
        const { start, count, width, gap } = tracks;
        const end = start + count * (width + gap) - gap;
        const bottom = Math.max(base.height, dropPosition ? previewHeight : 0);
        const inside =
          pointer &&
          pointer.x >= viewport.left &&
          pointer.x < viewport.right &&
          pointer.y >= viewport.top &&
          pointer.y < viewport.bottom &&
          inline >= start &&
          inline <= end &&
          vertical >= 0 &&
          vertical <= bottom;
        const index = inside
          ? findMasonryInsertion(
              slots,
              Math.floor((inline - start + gap / 2) / (width + gap)),
              vertical - offsetY,
              insertionIndex
            )
          : undefined;

        if (insertionIndex !== index) {
          insertionIndex = index;
          renderPreview();
        }
        if (!dropPosition) return;

        // Clamp before the overlay starts so the slot keeps its viewport position on commit.
        let dropIndex = index;
        if (release) {
          releasedLanes = orderedLanes.map((element) => ({
            element,
            index: Number(element.dataset.laneIndex),
          }));
          dropIndex = getMasonryDropIndex(
            releasedLanes.map((lane) => lane.index),
            orderedLanes.indexOf(source),
            index
          );
          const maxScroll = Math.max(0, previewHeight - scroller.clientHeight);
          if (scroller.scrollTop > maxScroll) scroller.scrollTop = Math.ceil(maxScroll);
        }
        return {
          index: dropIndex,
          destination: {
            x: left + (rtl ? container.clientWidth - dropPosition.x - width : dropPosition.x),
            y: container.getBoundingClientRect().top + container.clientTop + dropPosition.y,
          },
        };
      },
      canCommitDrop() {
        // Filtering or reordering during the overlay animation can invalidate the saved path.
        return (
          !!releasedLanes &&
          releasedLanes.length === container.children.length &&
          releasedLanes.every(
            ({ element, index }, i) =>
              element === container.children[i] && index === Number(element.dataset.laneIndex)
          )
        );
      },
      clear,
    };

    const layoutOnResize = rafThrottle(win, layout);
    const sizes = new ResizeObserver(layoutOnResize);
    const updateLanes = () => {
      lanes.forEach((lane) => {
        if (lane.parentElement !== container) {
          sizes.unobserve(lane);
          lanes.delete(lane);
        }
      });
      for (const lane of Array.from(container.children) as HTMLElement[]) {
        if (!lanes.has(lane)) {
          sizes.observe(lane, { box: 'border-box' });
          lanes.add(lane);
        }
      }
      layout();
    };
    const children = new MutationObserver(updateLanes);
    children.observe(container, { childList: true });
    sizes.observe(container);
    updateLanes();

    return () => {
      children.disconnect();
      sizes.disconnect();
      layoutOnResize.cancel();
      dragLayout.current = undefined;
      clear(false);
    };
  }, [enabled, laneWidth, dnd, ref]);

  return dragLayout;
}
