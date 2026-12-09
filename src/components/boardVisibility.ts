import { isCardComplete } from 'src/helpers/cardCompletion';

import { Board, Item, Lane } from './types';

export function getBoardVisibility(board: Board, doneStatus: string) {
  const hideCompleted = board?.data.settings['hide-completed-cards'] === true;
  const hideEmpty = board?.data.settings['hide-empty-lanes'] === true;
  if (!hideCompleted && !hideEmpty) return;

  const hiddenCards = hideCompleted ? new Set<Item>() : undefined;
  const hiddenLanes = hideEmpty ? new Set<Lane>() : undefined;
  for (const lane of board.children) {
    let visibleCount = lane.children.length;
    if (hiddenCards) {
      for (const card of lane.children) {
        if (isCardComplete(lane, card, doneStatus)) {
          hiddenCards.add(card);
          visibleCount--;
        }
      }
    }
    if (visibleCount === 0) hiddenLanes?.add(lane);
  }
  return { hiddenCards, hiddenLanes };
}
