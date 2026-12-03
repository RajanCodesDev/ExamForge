import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import { cn } from '@/lib/cn';

/**
 * Raw HTML is never enabled; react-markdown escapes it. Math and code highlighting
 * render as trusted generated markup. Link URLs are normalised by react-markdown, which
 * blocks javascript: and other unsafe protocols.
 */
export const MarkdownContent = memo(function MarkdownContent({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  return (
    <div className={cn('question-content break-words', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, rehypeHighlight]}
        skipHtml
        components={{
          a: ({ node: _node, ...props }) => (
            <a {...props} target="_blank" rel="noopener noreferrer" />
          ),
          img: ({ node: _node, src, alt }) =>
            src?.startsWith('data:image/') || src?.startsWith('blob:') ? (
              <img src={src} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <span role="img" aria-label={alt ?? 'Image'}>
                [External image blocked]
              </span>
            ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
