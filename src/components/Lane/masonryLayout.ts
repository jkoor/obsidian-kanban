import { Coordinates } from 'src/dnd/types';

export interface MasonryTracks {
  count: number;
  width: number;
  gap: number;
  start: number;
  top: number;
  bottom: number;
}

export function positionMasonryLanes(heights: number[], tracks: MasonryTracks) {
  const { count, width, gap, start, top, bottom } = tracks;
  const offsets = Array.from({ length: Math.min(count, heights.length) }, () => top);
  const positions = heights.map((height, index): Coordinates => {
    const track = index % count;
    const y = offsets[track];
    offsets[track] += height + gap;
    return { x: start + track * (width + gap), y };
  });
  return { positions, height: Math.max(top, ...offsets.map((offset) => offset - gap)) + bottom };
}

export function getMasonryPreviewOrder<T>(lanes: T[], sourceIndex: number, insertionIndex: number) {
  const order = [...lanes];
  const [source] = order.splice(sourceIndex, 1);
  order.splice(insertionIndex > sourceIndex ? insertionIndex - 1 : insertionIndex, 0, source);
  return order;
}

export function getMasonryDropIndex(
  laneIndices: number[],
  sourceIndex: number,
  insertionIndex: number
) {
  if (insertionIndex === sourceIndex || insertionIndex === sourceIndex + 1) {
    return laneIndices[sourceIndex];
  }
  return laneIndices[insertionIndex] ?? laneIndices[laneIndices.length - 1] + 1;
}

export function getMasonryInsertionSlots(
  heights: number[],
  sourceIndex: number,
  tracks: MasonryTracks
) {
  if (heights.length === 0) return [];
  const remaining = heights.filter((_, index) => index !== sourceIndex);
  // A slot's origin depends only on the preceding lanes in its track.
  return positionMasonryLanes([...remaining, 0], tracks).positions.map((position, index) => ({
    index: index > sourceIndex ? index + 1 : index,
    track: index % tracks.count,
    position,
  }));
}

export function findMasonryInsertion(
  slots: ReturnType<typeof getMasonryInsertionSlots>,
  track: number,
  top: number,
  current?: number
) {
  let bestIndex: number;
  let bestTrackDistance = Infinity;
  let bestDistance = Infinity;
  for (const slot of slots) {
    const trackDistance = Math.abs(slot.track - track);
    const distance = Math.abs(slot.position.y - top) - (slot.index === current ? 8 : 0);
    if (
      trackDistance < bestTrackDistance ||
      (trackDistance === bestTrackDistance && distance < bestDistance)
    ) {
      bestIndex = slot.index;
      bestTrackDistance = trackDistance;
      bestDistance = distance;
    }
  }
  return bestIndex;
}
