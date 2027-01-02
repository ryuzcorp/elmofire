import * as stylex from "@stylexjs/stylex";

type StyleArg = Parameters<typeof stylex.props>[0];

export interface IlhaStyleProps {
  class?: string;
  style?: Record<string, string | number>;
}

/**
 * Adapts `stylex.props(...)` to Ilha's `class` prop (instead of React's `className`)
 * and optionally composes a CoatX recipe class string ahead of StyleX atomic classes.
 */
export function sx(...styles: ReadonlyArray<StyleArg>): IlhaStyleProps {
  const { className, style } = stylex.props(...styles);
  const out: IlhaStyleProps = {};
  if (className) out.class = className;
  if (style && Object.keys(style).length > 0) {
    out.style = style as Record<string, string | number>;
  }
  return out;
}

export function cxSx(
  coatxClass: string | false | null | undefined,
  ...styles: ReadonlyArray<StyleArg>
): IlhaStyleProps {
  const { className, style } = stylex.props(...styles);
  const merged = [coatxClass || "", className || ""].filter(Boolean).join(" ");
  const out: IlhaStyleProps = {};
  if (merged) out.class = merged;
  if (style && Object.keys(style).length > 0) {
    out.style = style as Record<string, string | number>;
  }
  return out;
}
