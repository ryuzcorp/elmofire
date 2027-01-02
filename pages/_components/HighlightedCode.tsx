import * as stylex from "@stylexjs/stylex";
import { createHighlighter } from "@tanstack/highlight/core";
import { ini } from "@tanstack/highlight/languages/ini";
import { shell } from "@tanstack/highlight/languages/shell";
import { ts } from "@tanstack/highlight/languages/ts";
import { nordTheme } from "@tanstack/highlight/themes/nord";
import { sx } from "./sx.ts";

const highlighter = createHighlighter({
  languages: [ts, shell, ini],
});

const tokenStyles = stylex.create({
  attr: { color: "var(--hl-attr)" },
  "code-inline": { color: "var(--hl-code-inline)" },
  command: { color: "var(--hl-command)" },
  comment: { color: "var(--hl-comment)", fontStyle: "italic" },
  deleted: { color: "var(--hl-deleted)" },
  function: { color: "var(--hl-function)" },
  heading: { color: "var(--hl-heading)", fontWeight: 600 },
  inserted: { color: "var(--hl-inserted)" },
  keyword: { color: "var(--hl-keyword)" },
  link: { color: "var(--hl-link)" },
  literal: { color: "var(--hl-literal)" },
  meta: { color: "var(--hl-meta)" },
  number: { color: "var(--hl-number)" },
  operator: { color: "var(--hl-operator)" },
  property: { color: "var(--hl-property)" },
  selector: { color: "var(--hl-selector)" },
  string: { color: "var(--hl-string)" },
  tag: { color: "var(--hl-tag)" },
  token: { color: "var(--hl-token)" },
  type: { color: "var(--hl-type)" },
  variable: { color: "var(--hl-variable)" },
});

const nordCssVars = Object.entries(nordTheme.tokens)
  .map(([k, v]) => `--hl-${k}:${v}`)
  .join(";");

export type CodeLang = "ts" | "shell" | "ini";

type TokenKey = keyof typeof tokenStyles;

export function HighlightedCode({ code, lang }: { code: string; lang: CodeLang }) {
  const result = highlighter.tokenize(code, { lang });

  return (
    <span style={nordCssVars}>
      {result.tokens.map((tok, i) => {
        const key = tok.className as TokenKey | undefined;
        const st = key && key in tokenStyles ? tokenStyles[key] : tokenStyles.token;
        return (
          <span key={i} {...sx(st)}>
            {tok.value}
          </span>
        );
      })}
    </span>
  );
}
