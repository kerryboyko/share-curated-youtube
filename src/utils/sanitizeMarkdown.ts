import type { Nodes, Parent, Root } from 'mdast';
import { remark } from 'remark';
import remarkGfm from 'remark-gfm';
import { EXIT, SKIP, visit } from 'unist-util-visit';

const processor = remark().use(remarkGfm);

// Maximum number of modification passes, excluding final verification.
// Bound repeated parsing when removing prohibited content exposes
// additional Markdown syntax. This is a processing safeguard.
const MAX_SANITIZATION_PASSES = 5;

interface RemovedElements {
  links: number;
  images: number;
  html: number;
}

export type SanitizationResult =
  | {
      success: true;
      markdown: string;
      removed: RemovedElements;
    }
  | {
      success: false;
      error: string;
    };

type RemovalCategory = keyof RemovedElements;

function getRemovalCategory(node: Nodes): RemovalCategory | undefined {
  if (
    node.type === 'link' ||
    node.type === 'linkReference' ||
    node.type === 'definition' ||
    node.type === 'footnoteReference' ||
    node.type === 'footnoteDefinition'
  ) {
    return 'links';
  }

  if (node.type === 'image' || node.type === 'imageReference') {
    return 'images';
  }

  if (node.type === 'html') {
    return 'html';
  }

  return undefined;
}

function removeScriptContents(parent: Parent, index: number): void {
  const end = parent.children.findIndex(
    (child, i) => i > index && child.type === 'html' && /^<\/script\s*>$/i.test(child.value),
  );

  if (end > index) {
    parent.children.splice(index + 1, end - index);
  }
}

function sanitizeNode(node: Nodes, parent: Parent, index: number, markdown: string): void {
  if (node.type === 'link' || node.type === 'linkReference') {
    const start = node.position?.start.offset;
    const keepLabel = start !== undefined && markdown[start] === '[';

    parent.children.splice(index, 1, ...(keepLabel ? node.children : []));

    return;
  }

  if (node.type === 'html' && /^<script[\s>]/i.test(node.value)) {
    removeScriptContents(parent, index);
  }

  parent.children.splice(index, 1);
}

function sanitizeTree(tree: Root, markdown: string, removed: RemovedElements): boolean {
  let changed = false;

  visit(tree, (node, index, parent) => {
    if (parent === undefined || index === undefined) {
      return;
    }

    const category = getRemovalCategory(node);

    if (category === undefined) {
      return;
    }

    sanitizeNode(node, parent, index, markdown);

    removed[category]++;
    changed = true;

    return [SKIP, index];
  });

  return changed;
}

export function containsProhibitedContent(tree: Root): boolean {
  let prohibited = false;

  visit(tree, (node) => {
    if (getRemovalCategory(node) !== undefined) {
      prohibited = true;

      return EXIT;
    }
  });

  return prohibited;
}

export function sanitizeMarkdown(input: string): SanitizationResult {
  const removed: RemovedElements = {
    links: 0,
    images: 0,
    html: 0,
  };

  let markdown = input;

  for (let pass = 0; pass < MAX_SANITIZATION_PASSES; pass++) {
    const tree = processor.parse(markdown);
    const changed = sanitizeTree(tree, markdown, removed);

    if (!changed) {
      return { success: true, markdown, removed };
    }

    markdown = processor.stringify(tree).trimEnd();
  }

  const finalTree = processor.parse(markdown);

  if (containsProhibitedContent(finalTree)) {
    return {
      success: false,
      error:
        'This Markdown is too complex to process. Try simplifying nested formatting or removing embedded links and HTML.',
    };
  }

  return { success: true, markdown, removed };
}
