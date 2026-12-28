import Markdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { sanitizeMarkdown } from '../../utils/sanitizeMarkdown';

const allowedElements = [
  'p',
  'br',
  'strong',
  'em',
  'del',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'pre',
  'code',
];

interface RendererProps {
  markdown: string;
}

export function Renderer({ markdown }: RendererProps) {
  const result = sanitizeMarkdown(markdown);

  if (!result.success) {
    return <p role="alert">{result.error}</p>;
  }

  return (
    <Markdown
      remarkPlugins={[remarkGfm, remarkBreaks]}
      allowedElements={allowedElements}
      skipHtml
      unwrapDisallowed
    >
      {result.markdown}
    </Markdown>
  );
}
