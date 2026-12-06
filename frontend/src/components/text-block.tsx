import { Fragment, type ReactNode } from "react";
export function TextBlock({
  text,
  onTerm,
  terms = [],
}: {
  text: string;
  onTerm: (id: string, el?: HTMLElement) => void;
  terms: { id: string; title: string }[];
}) {
  function vocabulary(value: string): ReactNode {
    return value
      .split(/\b(FOB|CIF|EXW|MOQ|REACH|SOHO|T\/T|O\/A|PI)\b/gi)
      .map((part, i) => {
        const term = /^(FOB|CIF|EXW|MOQ|REACH|SOHO|T\/T|O\/A|PI)$/i.test(part)
          ? terms.find((t) =>
              t.title.toLowerCase().includes(part.toLowerCase()),
            )
          : null;
        return term ? (
          <button
            className="term-inline"
            key={i}
            onClick={(event) => onTerm(term.id, event.currentTarget)}
          >
            {part}
          </button>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        );
      });
  }
  function inline(value: string): ReactNode {
    return value
      .split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^\)\n]+\))/g)
      .map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**"))
          return <strong key={i}>{vocabulary(part.slice(2, -2))}</strong>;
        if (part.startsWith("`") && part.endsWith("`"))
          return <code key={i}>{part.slice(1, -1)}</code>;
        const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (link) {
          try {
            const url = new URL(link[2]);
            if (["https:", "http:"].includes(url.protocol))
              return (
                <a
                  key={i}
                  href={url.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {link[1]}
                </a>
              );
          } catch {}
          return <Fragment key={i}>{link[1]}</Fragment>;
        }
        return <Fragment key={i}>{vocabulary(part)}</Fragment>;
      });
  }
  return (
    <div className="readable-message">
      {text
        .split(/\r?\n/)
        .filter(
          (line, i, lines) => line.trim() || (i > 0 && lines[i - 1].trim()),
        )
        .map((line, i) => {
          const list = line.match(/^\s*(?:[-*]|\d+[.)、])\s+(.+)$/);
          return list ? (
            <div className="message-list-item" key={i}>
              <span>•</span>
              <div>{inline(list[1])}</div>
            </div>
          ) : (
            <p key={i}>{inline(line.replace(/^#{1,3}\s+/, "")) || "\u00a0"}</p>
          );
        })}
    </div>
  );
}
