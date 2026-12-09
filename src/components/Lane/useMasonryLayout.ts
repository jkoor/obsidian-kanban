import { RefObject, useContext, useLayoutEffect } from 'preact/compat';
import { DndManagerContext } from 'src/dnd/components/context';

export function useMasonryLayout(
  ref: RefObject<HTMLDivElement>,
  enabled: boolean,
  laneWidth?: number
) {
  const dnd = useContext(DndManagerContext);

  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    if (!enabled) {
      dnd?.emitter.emit('scrollResize');
      dnd?.refreshHitboxes();
      return;
    }

    const win = container.win;
    const lanes = new Set<HTMLElement>();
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
      container.style.setProperty('--masonry-lane-width', `${slotWidth}px`);

      const orderedLanes = Array.from(container.children) as HTMLElement[];
      const heights = orderedLanes.map((lane) => lane.getBoundingClientRect().height);
      const offsets = Array.from({ length: Math.min(count, orderedLanes.length) }, () => top);
      orderedLanes.forEach((lane, index) => {
        // Keep the lane in the same track when cards change its height.
        const track = index % count;
        lane.style.setProperty('--masonry-lane-x', `${start + track * (slotWidth + gap)}px`);
        lane.style.setProperty('--masonry-lane-y', `${offsets[track]}px`);
        offsets[track] += heights[index] + gap;
      });

      const height = `${Math.max(top, ...offsets.map((offset) => offset - gap)) + end}px`;
      if (container.style.getPropertyValue('--masonry-height') !== height) {
        container.style.setProperty('--masonry-height', height);
        dnd?.emitter.emit('scrollResize');
      }
      dnd?.refreshHitboxes();
    };

    const sizes = new ResizeObserver(layout);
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
    };
  }, [enabled, laneWidth, dnd, ref]);
}
