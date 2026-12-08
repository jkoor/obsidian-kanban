export const choicesScript = /[\\/]choices\.js[\\/]public[\\/]assets[\\/]scripts[\\/]choices\.js$/;

export function patchChoicesWindow(source) {
  const addRoot = 'var _document = document,';
  const removeRoot = 'var _document2 = document,';
  if (!source.includes(addRoot) || !source.includes(removeRoot)) {
    throw new Error('The Choices.js event listener patch no longer matches the bundled source');
  }

  // Choices.js 9 binds document-level events in the plugin's window.
  // Keep the original event root so destroy can remove listeners after reparenting.
  return source
    .replace(addRoot, 'var _document = this._eventDocument = this.passedElement.element.ownerDocument,')
    .replace(removeRoot, 'var _document2 = this._eventDocument,');
}
