export declare const GLYPHS: {
  readonly 'arrow-up-right': string; readonly 'arrow-right': string; readonly 'arrow-left': string;
  readonly 'arrow-down': string; readonly 'arrow-up': string; readonly 'arrow-down-right': string;
  readonly plus: string; readonly minus: string; readonly close: string; readonly check: string;
  readonly 'chevron-down': string; readonly 'chevron-right': string; readonly sun: string;
  readonly snowflake: string; readonly airflow: string; readonly 'rotate-left': string;
  readonly 'rotate-right': string; readonly download: string; readonly undo: string;
  readonly warning: string; readonly phone: string; readonly mail: string; readonly 'map-pin': string;
  readonly menu: string; readonly cube: string; readonly play: string; readonly spark: string;
  readonly compass: string; readonly dot: string;
};
export declare function glyph(name: keyof typeof GLYPHS, className?: string): string;
export declare function glyphMask(name: keyof typeof GLYPHS, strokeWidth?: number): string;
export declare const GLYPH_CSS: string;
export declare function replaceTextGlyphs(html: string): string;
export declare function labelWithGlyph(label: string, name: keyof typeof GLYPHS): string;
export declare const GLYPH_ISOLATION_CSS: string;
