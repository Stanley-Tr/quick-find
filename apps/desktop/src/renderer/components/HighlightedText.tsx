import React from 'react';
import { splitHighlightedSegments } from '../lib/highlight.js';

interface HighlightedTextProps {
  text: string;
  keywords: readonly string[];
  className?: string;
}

export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  keywords,
  className,
}) => {
  const segments = splitHighlightedSegments(text, keywords);
  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.highlighted ? (
          <mark key={idx} className="qf-mark">
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        ),
      )}
    </span>
  );
};
