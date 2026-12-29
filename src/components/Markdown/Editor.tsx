'use client';

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MARKDOWN_MAX_LENGTH } from '../../utils/markdown';
import { sanitizeMarkdown } from '../../utils/sanitizeMarkdown';
import { Renderer } from './Renderer';
import styles from './Markdown.module.scss';

interface MarkdownEditorProps {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}

function FormattingHelp() {
  return (
    <details className={styles.help}>
      <summary>Markdown formatting help</summary>

      <p>
        Use <code>**bold**</code>, <code>*italics*</code> or <code>~~strikethrough~~</code>.
      </p>

      <p>
        Start a line with <code>## </code> for a heading or <code>- </code> for a list.
      </p>

      <p>Links, images and embedded HTML are removed when you save.</p>
    </details>
  );
}

export function MarkdownEditor({
  name,
  label,
  value,
  onChange,
  maxLength = MARKDOWN_MAX_LENGTH,
  placeholder,
  required = false,
  disabled = false,
}: MarkdownEditorProps) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);

  const result = useMemo(() => sanitizeMarkdown(value), [value]);

  const warning = result.success && Object.values(result.removed).some((count) => count > 0);

  let error = '';

  if (!result.success) {
    error = result.error;
  } else if (value.length > maxLength || result.markdown.length > maxLength) {
    error = `Shorten the text to ${maxLength} characters or fewer.`;
  } else if (required && result.markdown.trim() === '') {
    error = 'Enter some text that will appear when published.';
  }

  useLayoutEffect(() => {
    field.current?.setCustomValidity(error);
  }, [error]);

  return (
    <div>
      <label htmlFor={id}>{label}</label>

      <textarea
        id={id}
        ref={field}
        className={styles.textarea}
        name={name}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        maxLength={maxLength}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-invalid={error !== ''}
        aria-describedby={`${id}-count ${id}-message`}
      />

      <small id={`${id}-count`}>
        {value.length} / {maxLength}
      </small>

      <div id={`${id}-message`}>
        {warning ? (
          <output>Links, images and embedded HTML will be removed when you save.</output>
        ) : null}

        {error !== '' ? <p role="alert">{error}</p> : null}
      </div>

      <FormattingHelp />

      <label>
        <input
          type="checkbox"
          checked={preview}
          onChange={(event) => setPreview(event.currentTarget.checked)}
        />
        Show preview
      </label>

      {preview && result.success ? (
        <section aria-label={`${label} preview`}>
          {result.markdown.trim() === '' ? (
            <p>Nothing to preview.</p>
          ) : (
            <Renderer markdown={result.markdown} />
          )}
        </section>
      ) : null}
    </div>
  );
}
