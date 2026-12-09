import { RefObject } from 'preact';
import { useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MasonryDragLayout } from 'src/components/Lane/useMasonryLayout';

import { SortManager } from '../managers/SortManager';
import { Axis, WithChildren } from '../types';
import { DndManagerContext, SortManagerContext } from './context';

interface SortableProps extends WithChildren {
  axis: Axis;
  onSortChange?: (isSorting: boolean) => void;
  collapsePlaceholderOnLeave?: boolean;
  masonryLayout?: RefObject<MasonryDragLayout>;
}

export function StaticSortable(props: SortableProps) {
  return <>{props.children}</>;
}

export function Sortable({
  axis,
  children,
  onSortChange,
  collapsePlaceholderOnLeave = false,
  masonryLayout,
}: SortableProps) {
  const dndManager = useContext(DndManagerContext);
  const managerRef = useRef<SortManager>();
  const sortManager = useMemo(() => {
    if (dndManager) {
      if (managerRef.current) {
        managerRef.current.destroy();
      }

      const manager = new SortManager(dndManager, axis, onSortChange, masonryLayout);

      managerRef.current = manager;

      return manager;
    }

    return null;
  }, [dndManager, axis, onSortChange, masonryLayout]);

  useEffect(() => {
    return () => managerRef.current?.destroy();
  }, []);

  if (!sortManager) {
    return null;
  }

  sortManager.collapsePlaceholderOnLeave = collapsePlaceholderOnLeave;
  return <SortManagerContext.Provider value={sortManager}>{children}</SortManagerContext.Provider>;
}

export function useIsSorting() {
  const sortManager = useContext(SortManagerContext);
  const [isSorting, setIsSorting] = useState(false);

  useEffect(() => {
    sortManager.addSortNotifier(setIsSorting);
    return () => sortManager.removeSortNotifier(setIsSorting);
  }, [sortManager]);

  return isSorting;
}
