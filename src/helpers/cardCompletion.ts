import { Item, Lane } from 'src/components/types';

export function isCardComplete(lane: Lane, item: Item, doneStatus: string) {
  return (
    !!lane.data.shouldMarkItemsComplete || (item.data.checked && item.data.checkChar === doneStatus)
  );
}
