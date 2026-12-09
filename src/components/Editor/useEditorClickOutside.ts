import { RefObject, useLayoutEffect } from 'preact/compat';

import { c } from '../helpers';

const editorControlSelector = `.${c('ignore-click-outside')}, .mobile-toolbar, .suggestion-container`;

export function bindEditorClickOutside(editor: HTMLElement, onClickOutside: () => void) {
  const doc = editor.ownerDocument;
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    if (!target || editor.contains(target) || target.closest?.(editorControlSelector)) return;
    onClickOutside();
  };

  // Save before the clicked control can update the board or navigate away.
  doc.addEventListener('click', onClick, true);
  return () => doc.removeEventListener('click', onClick, true);
}

export function useEditorClickOutside(
  editorRef: RefObject<HTMLElement>,
  onClickOutside?: () => void
) {
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (editor && onClickOutside) return bindEditorClickOutside(editor, onClickOutside);
  }, [editorRef, onClickOutside]);
}
