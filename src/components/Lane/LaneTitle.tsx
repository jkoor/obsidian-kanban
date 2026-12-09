import { EditorView } from '@codemirror/view';
import classcat from 'classcat';
import { Dispatch, StateUpdater, useCallback, useContext } from 'preact/hooks';
import { laneTitleWithMaxItems } from 'src/helpers';

import { MarkdownEditor, allowNewLine } from '../Editor/MarkdownEditor';
import { MarkdownRenderer } from '../MarkdownRenderer/MarkdownRenderer';
import { KanbanContext } from '../context';
import { c } from '../helpers';
import { EditState, EditingState, isEditing } from '../types';

export interface LaneTitleProps {
  title: string;
  maxItems?: number;
  editState: EditState;
  setEditState: Dispatch<StateUpdater<EditState>>;
  onChange: (str: string) => void;
  id: string;
}

export function LaneLimitCounter({
  maxItems,
  itemCount,
  editState,
}: {
  maxItems: number;
  itemCount: number;
  editState: EditState;
}) {
  const { stateManager } = useContext(KanbanContext);
  const hideCount = stateManager.getSetting('hide-card-count');

  if (hideCount || isEditing(editState)) return null;

  return (
    <div
      className={classcat([
        c('lane-title-count'),
        {
          'wip-exceeded': maxItems && maxItems < itemCount,
        },
      ])}
    >
      {itemCount}
      {maxItems > 0 && (
        <>
          <span className={c('lane-title-count-separator')}>/</span>
          <span className={c('lane-title-count-limit')}>{maxItems}</span>
        </>
      )}
    </div>
  );
}

export function LaneTitle({ maxItems, editState, setEditState, title, onChange }: LaneTitleProps) {
  const { stateManager } = useContext(KanbanContext);
  const value = laneTitleWithMaxItems(title, maxItems);
  const onSubmit = useCallback(
    (cm: EditorView) => {
      const draft = cm.state.doc.toString();
      if (draft !== value) onChange(draft.trim());
      setEditState(EditingState.complete);
    },
    [onChange, setEditState, value]
  );
  const onEnter = useCallback(
    (cm: EditorView, mod: boolean, shift: boolean) => {
      if (!allowNewLine(stateManager, mod, shift)) {
        onSubmit(cm);
        return true;
      }
    },
    [onSubmit, stateManager]
  );
  const onEscape = useCallback(() => setEditState(EditingState.cancel), [setEditState]);

  return (
    <div className={c('lane-title')}>
      {isEditing(editState) ? (
        <MarkdownEditor
          editState={editState}
          className={c('lane-input')}
          onEnter={onEnter}
          onEscape={onEscape}
          onSubmit={onSubmit}
          submitOnClickOutside
          value={value}
        />
      ) : (
        <div className={c('lane-title-text')}>
          <MarkdownRenderer markdownString={title} />
        </div>
      )}
    </div>
  );
}
