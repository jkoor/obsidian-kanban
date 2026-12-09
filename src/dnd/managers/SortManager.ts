import { RefObject } from 'preact/compat';
import { MasonryDragLayout } from 'src/components/Lane/useMasonryLayout';
import { generateInstanceId } from 'src/components/helpers';
import { DataTypes } from 'src/components/types';

import { Axis, Entity } from '../types';
import { getDropDuration, removeStyle, setStyle, transitions } from '../util/animation';
import { getHitboxDimensions, getLaneInsertion } from '../util/hitbox';
import { SiblingDirection, getSiblingDirection } from '../util/path';
import { DndManager } from './DndManager';
import { DragEventData } from './DragManager';

type EntityAndElement = [Entity, HTMLElement, HTMLElement];

interface Dimensions {
  width: number;
  height: number;
}

const emptyDimensions: Dimensions = {
  width: 0,
  height: 0,
};

export const dragLeaveDebounceLength = 100;

export class SortManager {
  dndManager: DndManager;
  sortables: Map<string, EntityAndElement>;
  shifted: Set<string>;
  hidden: Set<string>;
  isSorting: boolean;
  isPlaceholderActive: boolean;
  collapsePlaceholderOnLeave = false;
  axis: Axis;
  placeholder: EntityAndElement | null;
  laneInsertionTarget?: HTMLElement;
  instanceId: string;
  private masonryDrag?: { source: EntityAndElement; layout: MasonryDragLayout };

  sortListeners: Array<(isSorting: boolean) => void>;

  constructor(
    dndManager: DndManager,
    axis: Axis,
    onSortChange?: (isSorting: boolean) => void,
    private masonryLayout?: RefObject<MasonryDragLayout>
  ) {
    this.instanceId = generateInstanceId();
    this.dndManager = dndManager;
    this.sortables = new Map();
    this.shifted = new Set();
    this.hidden = new Set();
    this.isSorting = false;
    this.axis = axis;
    this.placeholder = null;
    this.sortListeners = onSortChange ? [onSortChange] : [];

    dndManager.dragManager.emitter.on('dragStart', this.handleDragStart);
    dndManager.dragManager.emitter.on('dragEnd', this.handleDragEnd);
    dndManager.dragManager.emitter.on('dragEnter', this.handleDragEnter);
    dndManager.dragManager.emitter.on('dragLeave', this.handleDragLeave);
    dndManager.dragManager.emitter.on('dragMove', this.handleDragMove);
  }

  destroy() {
    this.dndManager.win.clearTimeout(this.dragLeaveTimeout);
    this.dndManager.win.clearTimeout(this.dragEndTimeout);
    this.clearLaneInsertion();
    this.clearMasonryDrag(false);

    this.dndManager.dragManager.emitter.off('dragStart', this.handleDragStart);
    this.dndManager.dragManager.emitter.off('dragEnd', this.handleDragEnd);
    this.dndManager.dragManager.emitter.off('dragEnter', this.handleDragEnter);
    this.dndManager.dragManager.emitter.off('dragLeave', this.handleDragLeave);
    this.dndManager.dragManager.emitter.off('dragMove', this.handleDragMove);
  }

  registerSortable(id: string, entity: Entity, el: HTMLElement, measureEl: HTMLElement) {
    const type = entity.getData().type;

    this.sortables.set(id, [entity, el, measureEl]);

    if (type === 'placeholder') {
      this.placeholder = [entity, el, measureEl];
      measureEl.dataset.axis = this.axis;
      setStyle(measureEl, 'transition', transitions.none);
    } else {
      setStyle(el, 'transition', transitions.none);
    }
  }

  unregisterSortable(id: string) {
    this.sortables.delete(id);
  }

  hitboxDimensions = emptyDimensions;

  handleDragStart = ({ dragEntity, dragEntityMargin, dragOriginHitbox }: DragEventData) => {
    const source = this.sortables.get(dragEntity?.entityId);

    if (!dragEntity || !source || !dragOriginHitbox) {
      return;
    }
    if (dragEntity.getData().masonryLane && dragEntity.getData().type === DataTypes.Lane) {
      const layout = this.masonryLayout?.current;
      if (layout) {
        this.masonryDrag = { source, layout };
        layout.start(source[2]);
        this.dndManager.dragManager.getMasonryDrop = this.getMasonryDrop;
      }
      return;
    }

    this.setSortState(true);
    this.hitboxDimensions = getHitboxDimensions(dragOriginHitbox, dragEntityMargin);
    this.activatePlaceholder(this.hitboxDimensions, transitions.none);

    this.sortables.forEach(([entity, el, measureEl]) => {
      const siblingDirection = getSiblingDirection(dragEntity.getPath(), entity.getPath());
      const entityId = entity.entityId;

      if (siblingDirection === SiblingDirection.Self) {
        this.hidden.add(entityId);
        return this.hideDraggingEntity(measureEl);
      }

      if (siblingDirection === SiblingDirection.After) {
        if (!this.shifted.has(entityId)) {
          this.shifted.add(entityId);
        }

        this.shiftEl(el, transitions.none, this.hitboxDimensions);
      }
    });
  };

  resetSelf({
    maintainHidden,
    maintainPlaceholder,
    shiftTransition,
    placeholderTransition,
  }: {
    maintainHidden?: boolean;
    maintainPlaceholder?: boolean;
    shiftTransition?: string;
    placeholderTransition?: string;
  }) {
    if (this.isSorting) {
      this.setSortState(false);
    }

    if (this.isPlaceholderActive && !maintainPlaceholder) {
      this.deactivatePlaceholder(placeholderTransition);
    }

    if (this.shifted.size > 0) {
      this.shifted.forEach((entityId) => {
        if (this.sortables.has(entityId)) {
          const [, el] = this.sortables.get(entityId);
          this.resetEl(el, shiftTransition);
        }
      });

      this.shifted.clear();
    }

    if (!maintainHidden && this.hidden.size > 0) {
      this.hidden.forEach((entityId) => {
        if (this.sortables.has(entityId)) {
          const [, , measure] = this.sortables.get(entityId);
          this.resetEl(measure, shiftTransition);
        }
      });

      this.hidden.clear();
    }
  }

  private dragEndTimeout = 0;
  handleDragEnd = ({
    primaryIntersection,
    dragPosition,
    dragOriginHitbox,
    dragEntity,
    dropAnimation,
    masonryInsertionIndex,
  }: DragEventData) => {
    this.clearLaneInsertion();
    if (dragEntity && this.masonryDrag?.source[0].entityId === dragEntity.entityId) {
      const { source, layout } = this.masonryDrag;
      if (!dropAnimation) {
        this.clearMasonryDrag(true);
        return;
      }

      const index = masonryInsertionIndex;
      const [from] = dragEntity.getPath();
      const { win } = this.dndManager;
      this.dragEndTimeout = win.setTimeout(() => {
        try {
          if (
            index !== from &&
            index !== from + 1 &&
            this.masonryLayout.current === layout &&
            this.sortables.get(dragEntity.entityId) === source &&
            layout.canCommitDrop()
          ) {
            this.dndManager.onDrop(dragEntity, { ...dragEntity, getPath: () => [index] });
          }
        } finally {
          // Let the committed lane order render before removing the preview offsets.
          win.queueMicrotask(() => this.clearMasonryDrag(false));
        }
      }, dropAnimation.duration);
      return;
    }

    if (masonryInsertionIndex !== undefined) {
      this.resetSelf({ maintainHidden: false });
      return;
    }

    if (this.isMasonryLaneDrop(dragEntity, primaryIntersection)) {
      const index = this.getMasonryInsertionIndex(primaryIntersection, dragPosition);
      this.dndManager.onDrop(dragEntity, {
        ...primaryIntersection,
        getPath: () => [index],
      });
      return;
    }

    const resetDroparea = () => {
      if (primaryIntersection && dragEntity) {
        const { acceptsSort } = primaryIntersection.getData();
        const inDroparea = acceptsSort && !acceptsSort.includes(dragEntity.getData().type);
        if (inDroparea) {
          const sortable = this.sortables.get(primaryIntersection.entityId);
          if (sortable) sortable[2].removeClass('is-dropping');
        }
      }
    };

    if (!this.isSorting || !dragPosition || !dragOriginHitbox || !dragEntity) {
      resetDroparea();

      if (!primaryIntersection && dragEntity && this.sortables.has(dragEntity.entityId)) {
        return this.resetSelf({ maintainHidden: false });
      }

      if (primaryIntersection && dragEntity) {
        const dropHitbox = primaryIntersection?.getHitbox() || dragOriginHitbox;
        const dropDuration = getDropDuration({
          position: dragPosition,
          destination: {
            x: dropHitbox[0],
            y: dropHitbox[1],
          },
        });

        return this.dndManager.win.setTimeout(() => {
          this.resetSelf({ maintainHidden: false });
        }, dropDuration);
      }

      return this.resetSelf({ maintainHidden: true });
    }

    const { win } = this.dndManager;
    win.clearTimeout(this.dragEnterTimeout);
    win.clearTimeout(this.dragLeaveTimeout);
    win.clearTimeout(this.dragEndTimeout);

    const dropHitbox = primaryIntersection?.getHitbox() || dragOriginHitbox;
    const dropDuration =
      dragEntity.scopeId === 'htmldnd'
        ? 0
        : getDropDuration({
            position: dragPosition,
            destination: {
              x: dropHitbox[0],
              y: dropHitbox[1],
            },
          });

    this.dragEndTimeout = win.setTimeout(() => {
      const dragEntityId = dragEntity.entityId.split(':::').pop();
      const primaryIntersectionId = primaryIntersection?.entityId.split(':::').pop();

      resetDroparea();

      if (
        primaryIntersection &&
        this.sortables.has(primaryIntersection.entityId) &&
        primaryIntersectionId !== dragEntityId
      ) {
        this.dndManager.onDrop(dragEntity, primaryIntersection);
      }

      this.resetSelf({
        maintainHidden: false,
        shiftTransition: transitions.none,
        placeholderTransition: transitions.none,
      });
    }, dropDuration);

    this.hitboxDimensions = emptyDimensions;
  };

  private dragEnterTimeout = 0;
  handleDragEnter = ({
    dragEntity,
    dragEntityMargin,
    dragOriginHitbox,
    primaryIntersection,
  }: DragEventData) => {
    const id = primaryIntersection?.entityId;
    const haveSortable = id ? this.sortables.has(id) : null;

    if (!dragEntity || !primaryIntersection || !haveSortable || !dragOriginHitbox) {
      if (!haveSortable && this.isSorting) {
        this.resetSelf({ maintainHidden: true, maintainPlaceholder: true });
      }

      return;
    }

    if (dragEntity.entityId === primaryIntersection.entityId) {
      return;
    }
    if (this.isMasonryLaneDrop(dragEntity, primaryIntersection)) return;

    const { win } = this.dndManager;

    win.clearTimeout(this.dragLeaveTimeout);
    win.clearTimeout(this.dragEnterTimeout);

    this.dragEnterTimeout = win.setTimeout(() => {
      const dims = (this.hitboxDimensions = getHitboxDimensions(
        dragOriginHitbox,
        dragEntityMargin
      ));
      this.setSortState(true);
      this.activatePlaceholder(dims, transitions.placeholder);

      const { acceptsSort } = primaryIntersection.getData();
      const inDroparea = acceptsSort && !acceptsSort.includes(dragEntity.getData().type);

      if (inDroparea) {
        const sortable = this.sortables.get(primaryIntersection.entityId);
        if (sortable) sortable[2].addClass('is-dropping');

        this.sortables.forEach(([entity, el]) => {
          const entityId = entity.entityId;
          if (this.shifted.has(entityId)) {
            this.shifted.delete(entityId);
            this.resetEl(el);
          }
        });
        return;
      }

      this.sortables.forEach(([entity, el]) => {
        const siblingDirection = getSiblingDirection(
          primaryIntersection.getPath(),
          entity.getPath()
        );

        const entityId = entity.entityId;

        if (
          !this.hidden.has(entityId) &&
          (siblingDirection === SiblingDirection.Self ||
            siblingDirection === SiblingDirection.After)
        ) {
          if (!this.shifted.has(entityId)) {
            this.shifted.add(entityId);
            this.shiftEl(el, transitions.outOfTheWay, dims);
          }
        } else if (this.shifted.has(entityId)) {
          this.shifted.delete(entityId);
          this.resetEl(el);
        }
      });
    }, 10);
  };

  private dragLeaveTimeout = 0;
  handleDragLeave = ({ dragEntity, primaryIntersection, nextIntersection }: DragEventData) => {
    if (this.isMasonryLaneDrop(dragEntity, primaryIntersection)) this.clearLaneInsertion();
    if (!this.isSorting) return;

    const { acceptsSort } = primaryIntersection.getData();
    const inDroparea = acceptsSort && !acceptsSort.includes(dragEntity.getData().type);
    if (inDroparea) {
      const sortable = this.sortables.get(primaryIntersection.entityId);
      if (sortable) sortable[2].removeClass('is-dropping');
    }

    const { win } = this.dndManager;
    win.clearTimeout(this.dragLeaveTimeout);
    win.clearTimeout(this.dragEnterTimeout);
    if (
      this.collapsePlaceholderOnLeave &&
      !this.sortables.has(dragEntity.entityId) &&
      !this.sortables.has(nextIntersection?.entityId)
    ) {
      this.resetSelf({ placeholderTransition: transitions.none });
      return;
    }

    this.dragLeaveTimeout = win.setTimeout(() => {
      this.resetSelf({ maintainHidden: true, maintainPlaceholder: true });
    }, dragLeaveDebounceLength);

    this.hitboxDimensions = emptyDimensions;
  };

  private isMasonryLaneDrop(drag?: Entity, target?: Entity) {
    return (
      drag?.getData().type === DataTypes.Lane &&
      target?.getData().type === DataTypes.Lane &&
      target.getData().masonryLane &&
      this.sortables.has(target.entityId)
    );
  }

  private clearLaneInsertion() {
    if (this.laneInsertionTarget) delete this.laneInsertionTarget.dataset.laneInsertion;
    this.laneInsertionTarget = undefined;
  }

  private getMasonryInsertionIndex(target: Entity, pointer: DragEventData['dragPosition']) {
    return target.getPath()[0] + (getLaneInsertion(target, pointer) === 'after' ? 1 : 0);
  }

  private clearMasonryDrag(animate: boolean) {
    const { dragManager } = this.dndManager;
    if (dragManager.getMasonryDrop === this.getMasonryDrop) {
      dragManager.getMasonryDrop = undefined;
    }
    this.masonryDrag?.layout.clear(animate);
    this.masonryDrag = undefined;
  }

  private getMasonryDrop = (data: DragEventData) => this.updateMasonryPreview(data, true);

  private updateMasonryPreview(
    { dragEntity, dragOrigin, dragOriginHitbox, dragPosition }: DragEventData,
    release = false
  ) {
    const { source, layout } = this.masonryDrag;
    if (
      this.masonryLayout.current !== layout ||
      this.sortables.get(dragEntity.entityId) !== source
    ) {
      return;
    }

    const pointer = this.dndManager.dragManager.scrollIntersection ? undefined : dragPosition;
    return layout.preview(pointer, dragOrigin.y - dragOriginHitbox[1], release);
  }

  private handleDragMove = (data: DragEventData) => {
    const { dragEntity, primaryIntersection, dragPosition } = data;
    if (this.masonryDrag && this.masonryDrag.source[0].entityId === dragEntity?.entityId) {
      this.updateMasonryPreview(data);
      return;
    }
    if (!this.isMasonryLaneDrop(dragEntity, primaryIntersection)) return;

    const [, , lane] = this.sortables.get(primaryIntersection.entityId);
    if (this.laneInsertionTarget !== lane) this.clearLaneInsertion();
    this.laneInsertionTarget = lane;
    lane.dataset.laneInsertion = getLaneInsertion(primaryIntersection, dragPosition);
  };

  activatePlaceholder(dimensions: { width: number; height: number }, transition: string) {
    if (this.placeholder) {
      const isHorizontal = this.axis === 'horizontal';
      const [, , measure] = this.placeholder;

      setStyle(measure, 'transition', transition);
      setStyle(
        measure,
        isHorizontal ? 'width' : 'height',
        `${isHorizontal ? dimensions.width : dimensions.height}px`
      );

      this.isPlaceholderActive = true;
    }
  }

  deactivatePlaceholder(transition: string = transitions.placeholder) {
    if (this.placeholder) {
      const [, , measure] = this.placeholder;

      setStyle(measure, 'transition', transition);
      removeStyle(measure, 'width');
      removeStyle(measure, 'height');

      this.isPlaceholderActive = false;
    }
  }

  hideDraggingEntity(el: HTMLElement) {
    setStyle(el, 'display', 'none');
  }

  shiftEl(el: HTMLElement, transition: string, dimensions: { width: number; height: number }) {
    const shift =
      this.axis === 'horizontal'
        ? `translate3d(${dimensions.width}px, 0, 0)`
        : `translate3d(0, ${dimensions.height}px, 0)`;

    setStyle(el, 'transition', transition);
    setStyle(el, 'transform', shift);
  }

  resetEl(el: HTMLElement, transition: string = transitions.outOfTheWay) {
    setStyle(el, 'transition', transition);
    setStyle(el, 'transform', 'translate3d(0, 0, 0)');
    removeStyle(el, 'display');
  }

  addSortNotifier(fn: (isSorting: boolean) => void) {
    this.sortListeners.push(fn);
  }

  removeSortNotifier(fn: (isSorting: boolean) => void) {
    this.sortListeners = this.sortListeners.filter((listener) => listener !== fn);
  }

  setSortState(isSorting: boolean) {
    if (this.isSorting !== isSorting) {
      this.isSorting = isSorting;
      this.sortListeners.forEach((fn) => fn(isSorting));
    }
  }
}
