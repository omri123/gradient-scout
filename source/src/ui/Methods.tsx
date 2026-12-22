import type { ComponentChild } from 'preact';
import source from '../../docs/METHODS.md?raw';

/** Bold and italics only: all that docs/METHODS.md uses inside a line. */
function inline(text: string): ComponentChild[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*'))
      return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

/** Renders the small part of Markdown that docs/METHODS.md uses. */
export function renderMarkdown(text: string): ComponentChild[] {
  const out: ComponentChild[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!;
    const take = (marker: RegExp) => {
      const items: string[] = [];
      while (i < lines.length && marker.test(lines[i]!))
        items.push(lines[i++]!.replace(marker, ''));
      return items;
    };
    const key = i;
    if (line.trim() === '') i++;
    else if (line.startsWith('## ')) out.push(<h3 key={key}>{inline(lines[i++]!.slice(3))}</h3>);
    else if (line.startsWith('# ')) out.push(<h2 key={key}>{inline(lines[i++]!.slice(2))}</h2>);
    else if (/^- /.test(line))
      out.push(
        <ul key={key}>
          {take(/^- /).map((t, n) => (
            <li key={n}>{inline(t)}</li>
          ))}
        </ul>,
      );
    else if (/^\d+\. /.test(line))
      out.push(
        <ol key={key}>
          {take(/^\d+\. /).map((t, n) => (
            <li key={n}>{inline(t)}</li>
          ))}
        </ol>,
      );
    else if (/^> ?/.test(line))
      out.push(<blockquote key={key}>{inline(take(/^> ?/).join(' '))}</blockquote>);
    else out.push(<p key={key}>{inline(lines[i++]!)}</p>);
  }
  return out;
}

export function Methods() {
  return (
    <main>
      <section class="methods" data-testid="methods">
        {renderMarkdown(source)}
        <h3>Source code</h3>
        <p>
          The{' '}
          <a
            href="https://github.com/omri123/gradient-scout/tree/main/source"
            target="_blank"
            rel="noopener noreferrer"
          >
            source code, its tests and the validation results
          </a>{' '}
          are public, for anyone who wants to check the calculations.
        </p>
      </section>
    </main>
  );
}
