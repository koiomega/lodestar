import { GLYPHS } from './glyphs.mjs';
import './icon.css';

export type IconName = keyof typeof GLYPHS;

/**
 * Compass Loft glyph. Decorative by default: the adjacent text carries the
 * meaning, so the drawing is hidden from assistive technology.
 */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={`cl-icon cl-icon--${name}${className ? ` ${className}` : ''}`}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: GLYPHS[name] }}
    />
  );
}
