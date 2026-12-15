/**
 * Paleta acotada de las pizarras: relleno suave + borde del mismo tono. El texto va siempre en
 * tinta oscura (--c-text), que da contraste AA (≥ 7:1) sobre todos los rellenos.
 */
/** Las etiquetas (`label`) van en español: se traducen al pintarlas con `tr()`. */
export const SHAPE_COLORS = {
  white: { label: 'Blanco', fill: '#ffffff', stroke: '#8a96a8' },
  gray: { label: 'Gris', fill: '#eef1f6', stroke: '#7b8597' },
  blue: { label: 'Azul', fill: '#e3ecfd', stroke: '#2a6fe0' },
  teal: { label: 'Turquesa', fill: '#dcf2f3', stroke: '#1f8a94' },
  green: { label: 'Verde', fill: '#e1f4e8', stroke: '#2b9a59' },
  yellow: { label: 'Amarillo', fill: '#fdf3d3', stroke: '#b98a00' },
  orange: { label: 'Naranja', fill: '#fde8db', stroke: '#df6326' },
  red: { label: 'Rojo', fill: '#fbe3e1', stroke: '#d4443b' },
  purple: { label: 'Morado', fill: '#ece5fa', stroke: '#7b4fcb' },
} as const;
export type ShapeColor = keyof typeof SHAPE_COLORS;
export const SHAPE_COLOR_KEYS = Object.keys(SHAPE_COLORS) as ShapeColor[];

/** Notas adhesivas: tonos pastel algo más saturados que las formas. */
export const STICKY_COLORS = {
  yellow: { label: 'Amarillo', fill: '#fff1a8' },
  orange: { label: 'Naranja', fill: '#ffd9b8' },
  pink: { label: 'Rosa', fill: '#fbd3e0' },
  green: { label: 'Verde', fill: '#cdeccf' },
  blue: { label: 'Azul', fill: '#cfe3fb' },
  violet: { label: 'Violeta', fill: '#e2d7f7' },
} as const;
export type StickyColor = keyof typeof STICKY_COLORS;
export const STICKY_COLOR_KEYS = Object.keys(STICKY_COLORS) as StickyColor[];

export const FONT_SIZES = { s: 12, m: 14, l: 20, xl: 28 } as const;
export type FontSize = keyof typeof FONT_SIZES;

/** Conectores: siguen al tema (variables de global.css). */
export const CONNECTOR_COLOR = 'var(--c-connector)';
export const CONNECTOR_SELECTED = 'var(--c-primary)';

/** Color de relleno/borde para la miniatura y el minimapa. */
export function previewColors(type: string, color?: string): { fill: string; stroke: string } {
  if (type === 'sticky') {
    const c = STICKY_COLORS[(color as StickyColor) ?? 'yellow'] ?? STICKY_COLORS.yellow;
    return { fill: c.fill, stroke: c.fill };
  }
  if (type === 'frame') return { fill: '#f8fafc', stroke: '#c3ccd9' };
  if (type === 'text') return { fill: 'transparent', stroke: '#c3ccd9' };
  if (type === 'issueCard') return { fill: '#ffffff', stroke: '#2a6fe0' };
  if (type === 'gantt') return { fill: '#ffffff', stroke: '#7b8597' };
  const c = SHAPE_COLORS[(color as ShapeColor) ?? 'white'] ?? SHAPE_COLORS.white;
  return { fill: c.fill, stroke: c.stroke };
}
