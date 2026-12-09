import classcat from 'classcat';
import update from 'immutability-helper';
import { JSX, createPortal, memo, useCallback, useMemo } from 'preact/compat';

import { KanbanView } from './KanbanView';
import { DraggableItem } from './components/Item/Item';
import { DraggableLane } from './components/Lane/Lane';
import { KanbanContext, SearchContext } from './components/context';
import { c, maybeCompleteForMove } from './components/helpers';
import { Board, DataTypes, Item, Lane } from './components/types';
import { DndContext } from './dnd/components/DndContext';
import { DragOverlay } from './dnd/components/DragOverlay';
import { Entity } from './dnd/types';
import {
  getEntityFromPath,
  insertEntity,
  moveEntity,
  removeEntity,
  updateEntity,
} from './dnd/util/data';
import { getBoardModifiers } from './helpers/boardModifiers';
import KanbanPlugin from './main';
import { frontmatterKey } from './parsers/common';
import {
  getTaskStatusDone,
  getTaskStatusPreDone,
  toggleTask,
} from './parsers/helpers/inlineMetadata';

export function createApp(win: Window, plugin: KanbanPlugin) {
  return <DragDropApp win={win} plugin={plugin} />;
}

const View = memo(function View({ view }: { view: KanbanView }) {
  return createPortal(view.getPortal(), view.contentEl);
});

export function DragDropApp({ win, plugin }: { win: Window; plugin: KanbanPlugin }) {
  const views = plugin.useKanbanViews(win);
  const portals: JSX.Element[] = views.map((view) => <View key={view.id} view={view} />);

  const handleDrop = useCallback(
    (dragEntity: Entity, dropEntity: Entity) => {
      if (!dragEntity || !dropEntity) {
        return;
      }

      if (dragEntity.scopeId === 'htmldnd') {
        const data = dragEntity.getData();
        const stateManager = plugin.getStateManagerFromViewID(data.viewId, data.win);
        const { app, file } = stateManager;
        const dropPath = dropEntity.getPath();
        if (dropEntity.getData().type === DataTypes.Lane) dropPath.push(0);
        const destinationParent = getEntityFromPath(stateManager.state, dropPath.slice(0, -1));

        try {
          const items: Item[] = data.content.map((title: string) => {
            let item = stateManager.getNewItem(title, ' ');
            const isComplete = !!destinationParent?.data?.shouldMarkItemsComplete;

            if (isComplete) {
              item = update(item, { data: { checkChar: { $set: getTaskStatusPreDone(app) } } });
              const updates = toggleTask(app, item, file);
              if (updates) {
                const [itemStrings, checkChars, thisIndex] = updates;
                const nextItem = itemStrings[thisIndex];
                const checkChar = checkChars[thisIndex];
                return stateManager.getNewItem(nextItem, checkChar);
              }
            }

            return update(item, {
              data: {
                checked: {
                  $set: !!destinationParent?.data?.shouldMarkItemsComplete,
                },
                checkChar: {
                  $set: destinationParent?.data?.shouldMarkItemsComplete
                    ? getTaskStatusDone(app)
                    : ' ',
                },
              },
            });
          });

          return stateManager.setState((board) => insertEntity(board, dropPath, items));
        } catch (e) {
          stateManager.setError(e);
          console.error(e);
        }

        return;
      }

      const dragPath = dragEntity.getPath();
      const dropPath = dropEntity.getPath();
      const dragEntityData = dragEntity.getData();
      const dropEntityData = dropEntity.getData();
      const [, sourceFile] = dragEntity.scopeId.split(':::');
      const [, destinationFile] = dropEntity.scopeId.split(':::');

      const inDropArea =
        dropEntityData.acceptsSort && !dropEntityData.acceptsSort.includes(dragEntityData.type);

      // Same board
      if (sourceFile === destinationFile) {
        const view = plugin.getKanbanView(dragEntity.scopeId, dragEntityData.win);
        const stateManager = plugin.stateManagers.get(view.file);

        if (inDropArea) {
          dropPath.push(0);
        }

        return stateManager.setState((board) => {
          const entity = getEntityFromPath(board, dragPath);
          if (entity.id !== dragEntityData.id) return board;
          const newBoard: Board = moveEntity(
            board,
            dragPath,
            dropPath,
            (entity) => {
              if (entity.type === DataTypes.Item) {
                const { next } = maybeCompleteForMove(
                  stateManager,
                  board,
                  dragPath,
                  stateManager,
                  board,
                  dropPath,
                  entity
                );
                return next;
              }
              return entity;
            },
            (entity) => {
              if (entity.type === DataTypes.Item) {
                const { replacement } = maybeCompleteForMove(
                  stateManager,
                  board,
                  dragPath,
                  stateManager,
                  board,
                  dropPath,
                  entity
                );
                return replacement;
              }
            }
          );

          if (entity.type === DataTypes.Lane) {
            const from = dragPath.last();
            let to = dropPath.last();

            if (from < to) to -= 1;

            const collapsedState = view.getViewState('list-collapse');
            const op = (collapsedState: boolean[]) => {
              const newState = [...collapsedState];
              newState.splice(to, 0, newState.splice(from, 1)[0]);
              return newState;
            };

            view.setViewState('list-collapse', undefined, op);

            return update<Board>(newBoard, {
              data: { settings: { 'list-collapse': { $set: op(collapsedState) } } },
            });
          }

          // Remove sorting in the destination lane
          const destinationParentPath = dropPath.slice(0, -1);
          const destinationParent = getEntityFromPath(board, destinationParentPath);

          if (destinationParent?.data?.sorted !== undefined) {
            return updateEntity(newBoard, destinationParentPath, {
              data: {
                $unset: ['sorted'],
              },
            });
          }

          return newBoard;
        });
      }

      const sourceView = plugin.getKanbanView(dragEntity.scopeId, dragEntityData.win);
      const sourceStateManager = plugin.stateManagers.get(sourceView.file);
      const destinationView = plugin.getKanbanView(dropEntity.scopeId, dropEntityData.win);
      const destinationStateManager = plugin.stateManagers.get(destinationView.file);

      if (
        !sourceStateManager?.state ||
        !destinationStateManager?.state ||
        sourceStateManager.hasError() ||
        destinationStateManager.hasError()
      ) {
        return;
      }

      const sourceBoard = sourceStateManager.state;
      const destinationBoard = destinationStateManager.state;
      const entity = getEntityFromPath(sourceBoard, dragPath);
      if (entity.id !== dragEntityData.id) return;

      if (inDropArea) {
        const parent = getEntityFromPath(destinationBoard, dropPath);
        if (!parent) return;
        const shouldAppend =
          (destinationStateManager.getSetting('new-card-insertion-method') || 'append') ===
          'append';
        dropPath.push(shouldAppend ? parent.children.length : 0);
      }

      let sourceNext: Board;
      let destinationNext: Board;
      let removeCollapse: (state: boolean[]) => boolean[];
      let insertCollapse: (state: boolean[]) => boolean[];
      try {
        if (entity.type === DataTypes.Item) {
          const { next, replacement } = maybeCompleteForMove(
            sourceStateManager,
            sourceBoard,
            dragPath,
            destinationStateManager,
            destinationBoard,
            dropPath,
            entity
          );
          sourceNext = removeEntity(sourceBoard, dragPath, replacement);
          destinationNext = insertEntity(destinationBoard, dropPath, [next]);
        } else {
          const collapsed = sourceView.getViewState('list-collapse')[dragPath.last()];
          removeCollapse = (state) => {
            const next = [...state];
            next.splice(dragPath.last(), 1);
            return next;
          };
          insertCollapse = (state) => {
            const next = [...state];
            next.splice(dropPath.last(), 0, collapsed);
            return next;
          };
          sourceNext = update<Board>(removeEntity(sourceBoard, dragPath), {
            data: {
              settings: {
                'list-collapse': { $set: removeCollapse(sourceView.getViewState('list-collapse')) },
              },
            },
          });
          destinationNext = update<Board>(insertEntity(destinationBoard, dropPath, [entity]), {
            data: {
              settings: {
                'list-collapse': {
                  $set: insertCollapse(destinationView.getViewState('list-collapse')),
                },
              },
            },
          });
        }
      } catch (e) {
        sourceStateManager.setError(e);
        return;
      }

      // Validate both documents before committing either side of the move.
      try {
        sourceStateManager.parser.boardToMd(sourceNext);
      } catch (e) {
        sourceStateManager.setError(e);
        return;
      }
      if (insertCollapse) destinationView.setViewState('list-collapse', undefined, insertCollapse);
      if (!destinationStateManager.setState(destinationNext, true, 'reset')) return;
      if (removeCollapse) sourceView.setViewState('list-collapse', undefined, removeCollapse);
      sourceStateManager.setState(sourceNext, true, 'reset');
    },
    [views]
  );

  if (portals.length)
    return (
      <DndContext win={win} onDrop={handleDrop}>
        {...portals}
        <DragOverlay>
          {(entity, styles) => {
            const [data, context, overlayData] = useMemo(() => {
              if (entity.scopeId === 'htmldnd') {
                return [null, null];
              }

              const overlayData = entity.getData();

              const view = plugin.getKanbanView(entity.scopeId, overlayData.win);
              const stateManager = plugin.stateManagers.get(view.file);
              const data = getEntityFromPath(stateManager.state, entity.getPath());
              const boardModifiers = getBoardModifiers(view, stateManager);
              const filePath = view.file.path;

              return [
                data,
                {
                  view,
                  stateManager,
                  boardModifiers,
                  filePath,
                },
                overlayData,
              ] as const;
            }, [entity]);

            if (data?.type === DataTypes.Lane) {
              const boardView =
                context?.view.viewSettings[frontmatterKey] ||
                context?.stateManager.getSetting(frontmatterKey);
              const collapseState =
                context?.view.viewSettings['list-collapse'] ||
                context?.stateManager.getSetting('list-collapse');
              const laneIndex = entity.getPath().last();
              const masonryLane = overlayData.masonryLane;
              const vertical = masonryLane || boardView === 'list';

              return (
                <KanbanContext.Provider value={context}>
                  <div
                    className={classcat([
                      c('drag-container'),
                      {
                        [c('horizontal')]: !vertical,
                        [c('vertical')]: vertical,
                        [c('masonry-drag')]: masonryLane,
                      },
                    ])}
                    style={styles}
                  >
                    <SearchContext.Provider
                      value={masonryLane ? overlayData.masonryLaneSearch : null}
                    >
                      <DraggableLane
                        lane={data as Lane}
                        hiddenCards={overlayData.hiddenCards}
                        laneIndex={laneIndex}
                        isStatic={true}
                        isCollapsed={
                          masonryLane
                            ? overlayData.masonryLaneCollapsed
                            : !!collapseState[laneIndex]
                        }
                        collapseDir={vertical ? 'vertical' : 'horizontal'}
                        wrapLanes={masonryLane}
                      />
                    </SearchContext.Provider>
                  </div>
                </KanbanContext.Provider>
              );
            }

            if (data?.type === DataTypes.Item) {
              return (
                <KanbanContext.Provider value={context}>
                  <div className={c('drag-container')} style={styles}>
                    <DraggableItem item={data as Item} itemIndex={0} isStatic={true} />
                  </div>
                </KanbanContext.Provider>
              );
            }

            return <div />;
          }}
        </DragOverlay>
      </DndContext>
    );
}
