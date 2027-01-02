import * as stylex from "@stylexjs/stylex";
import { createHighlighter } from "@tanstack/highlight/core";
import { ini } from "@tanstack/highlight/languages/ini";
import { shell } from "@tanstack/highlight/languages/shell";
import { ts } from "@tanstack/highlight/languages/ts";
import type { HighlightTheme } from "@tanstack/highlight/theme";
import { sx } from "./sx.ts";

/**
 * Custom Elmofire ("St. Elmo") syntax highlight theme tuned to the site's
 * obsidian background, electric cyan plasma, ice teal, and warm amber accents.
 */
export const elmofireTheme: HighlightTheme = {
  name: "elmofire",
  type: "dark",
  background: "#070b12",
  foreground: "#dbe6f2",
  tokens: {
    attr: "#93c5fd",
    "code-inline": "#7ce8ff",
    command: "#7ce8ff",
    comment: "#56657d",
    deleted: "#ff5c77",
    function: "#7ce8ff",
    heading: "#f0f9ff",
    inserted: "#5eead4",
    keyword: "#03dffa",
    link: "#03dffa",
    literal: "#f5c97a",
    meta: "#56657d",
    number: "#f5c97a",
    operator: "#38bdf8",
    property: "#93c5fd",
    selector: "#5eead4",
    string: "#5eead4",
    tag: "#03dffa",
    token: "#cbd5e1",
    type: "#67e8f9",
    variable: "#e0f2fe",
  },
};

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

const themeCssVars = Object.entries(elmofireTheme.tokens)
  .map(([k, v]) => `--hl-${k}:${v}`)
  .join(";");

export type CodeLang = "ts" | "shell" | "ini";

type TokenKey = keyof typeof tokenStyles;

export function HighlightedCode({ code, lang }: { code: string; lang: CodeLang }) {
  const result = highlighter.tokenize(code, { lang });

  return (
    <span style={themeCssVars}>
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
