import type { ReactNode } from "react";

/*
 * Just enough Markdown for what a model writes back.
 *
 * Dependency-free, and element-based rather than HTML-based: everything
 * below builds React nodes, and nothing anywhere calls
 * dangerouslySetInnerHTML. That is the point. The text being rendered came
 * out of a language model, by way of whatever the job board happened to
 * contain, so it is not trusted input and must not be able to become
 * markup. A renderer that cannot emit HTML cannot be made to.
 *
 * Covered: headings, bold, italics, inline code, fenced code, links,
 * bullet and numbered lists, tables, blockquotes and rules. Anything else
 * falls through as the literal text it was written as, which is the right
 * failure: a stray construct reads oddly rather than disappearing.
 */

/** Anything that could execute is not a link; it stays as plain text. */
const safeHref = (href: string): string | null => {
  const trimmed = href.trim();
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
  /* Our own pages, written as /job-board or #section. */
  if (/^[/#]/.test(trimmed)) return trimmed;
  return null;
};

const INLINE =
  /(`[^`]+`)|(\[[^\]]*\]\([^)\s]*\))|(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*]+\*)|(_[^_]+_)/;

/** Bold, italics, code spans and links, in one pass over a line. */
function inline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let n = 0;

  while (rest.length > 0) {
    const match = INLINE.exec(rest);
    if (!match || match.index === undefined) {
      out.push(rest);
      break;
    }

    if (match.index > 0) out.push(rest.slice(0, match.index));
    const token = match[0];
    const id = `${key}-${n++}`;

    if (token.startsWith("`")) {
      out.push(
        <code key={id} className="md-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const split = token.indexOf("](");
      const label = token.slice(1, split);
      const href = safeHref(token.slice(split + 2, -1));
      out.push(
        href ? (
          <a
            key={id}
            href={href}
            className="md-link"
            /* The model may name an outside page; opening it must not
               hand that page a handle on this one. */
            {...(href.startsWith("http")
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          >
            {inline(label, id)}
          </a>
        ) : (
          token
        ),
      );
    } else if (token.startsWith("**") || token.startsWith("__")) {
      out.push(<strong key={id}>{inline(token.slice(2, -2), id)}</strong>);
    } else {
      out.push(<em key={id}>{inline(token.slice(1, -1), id)}</em>);
    }

    rest = rest.slice(match.index + token.length);
  }

  return out;
}

const isTableRule = (line: string) =>
  /^\s*\|?[\s:-]*-[\s:|-]*\|?\s*$/.test(line) && line.includes("-");

const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  const next = () => `b${key++}`;

  while (i < lines.length) {
    const line = lines[i];

    // Blank
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Fenced code
    if (/^\s*```/.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      i++; // the closing fence, or the end of the text
      blocks.push(
        <pre key={next()} className="md-pre">
          <code>{body.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // Rule
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
      blocks.push(<hr key={next()} className="md-rule" />);
      i++;
      continue;
    }

    // Heading
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = Math.min(heading[1].length, 6);
      const Tag = `h${level === 1 ? 2 : level}` as "h2";
      blocks.push(
        <Tag key={next()} className="md-heading" data-level={level}>
          {inline(heading[2])}
        </Tag>,
      );
      i++;
      continue;
    }

    // Table: a row, then a rule under it
    if (
      line.trim().startsWith("|") &&
      i + 1 < lines.length &&
      isTableRule(lines[i + 1])
    ) {
      const head = cellsOf(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|"))
        rows.push(cellsOf(lines[i++]));

      blocks.push(
        <div key={next()} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {head.map((cell, c) => (
                  <th key={c}>{inline(cell, `h${c}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c}>{inline(cell, `${r}-${c}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i]))
        body.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push(
        <blockquote key={next()} className="md-quote">
          <Markdown text={body.join("\n")} />
        </blockquote>,
      );
      continue;
    }

    // Lists
    const bullet = /^\s*[-*+]\s+(.*)$/;
    const numbered = /^\s*\d+[.)]\s+(.*)$/;

    if (bullet.test(line) || numbered.test(line)) {
      const ordered = !bullet.test(line);
      const pattern = ordered ? numbered : bullet;
      const items: string[] = [];

      while (i < lines.length && pattern.test(lines[i]))
        items.push(pattern.exec(lines[i++])![1]);

      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={next()} className="md-list" data-ordered={ordered}>
          {items.map((item, n) => (
            <li key={n}>{inline(item, `l${n}`)}</li>
          ))}
        </List>,
      );
      continue;
    }

    // Paragraph: consecutive lines until a blank or another block starts
    const body: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^\s*(```|>|#{1,6}\s|[-*+]\s|\d+[.)]\s)/.test(lines[i]) &&
      !lines[i].trim().startsWith("|")
    )
      body.push(lines[i++]);

    /* A line that begins a block we have not consumed would loop forever;
       take it as prose instead. */
    if (body.length === 0) body.push(lines[i++]);

    blocks.push(
      <p key={next()} className="md-p">
        {inline(body.join("\n"))}
      </p>,
    );
  }

  return <>{blocks}</>;
}
