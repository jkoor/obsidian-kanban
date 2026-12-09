import { Token } from 'mdast-util-from-markdown';

export function internalMarkdownLinks(
  process: (node: Record<string, any>, isEmbed: boolean, offset: number) => void
) {
  function exitLink(token: Token) {
    process(this.stack[this.stack.length - 1], false, token.start.offset);
    this.exit(token);
  }

  function exitImage(token: Token) {
    process(this.stack[this.stack.length - 1], true, token.start.offset);
    this.exit(token);
  }

  return {
    exit: {
      link: exitLink,
      image: exitImage,
    },
  };
}
