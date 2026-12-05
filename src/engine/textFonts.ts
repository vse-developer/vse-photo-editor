import type { TextLayer } from '../types/editor';

/**
 * Bundled offline font definition.
 * Every font face is loaded from ./fonts/fonts.css and local ./fonts/*.woff2 files.
 * Zero external requests are made.
 */
export interface TextFontDefinition {
  id: string;
  label: string;
  category: string;
  primaryFamily: string;
  /** CSS font-family stack with non-Latin/Sinhala bundled fallback so all scripts render offline. */
  cssFamily: string;
  /** Sample characters displayed in the font selector strip (each item styled in its own font). */
  previewSample: string;
  /** Available weights in the bundled woff2 files. */
  normalWeight: number;
  boldWeight: number;
  supportsItalic: boolean;
}

export const MAX_TEXT_LAYERS = 20;

export const QUICK_TEXT_COLORS = [
  '#FFFFFF',
  '#111827',
  '#F59E0B',
  '#EF4444',
  '#10B981',
  '#38BDF8',
  '#8B5CF6',
  '#EC4899',
  '#FDE047',
  '#FDBA74',
] as const;

/**
 * 11 curated bundled offline fonts spanning Clean Sans, Geometric Sans,
 * Editorial Serif, Classic Serif, Handwriting, Script, Display Poster,
 * Condensed, High-Contrast Serif, Monospace, and Sinhala/Non-Latin.
 */
export const TEXT_FONTS: TextFontDefinition[] = [
  {
    id: 'inter',
    label: 'Inter Clean Sans',
    category: 'Sans',
    primaryFamily: 'Inter',
    cssFamily: "'Inter', 'Noto Sans Sinhala', 'Noto Sans', sans-serif",
    previewSample: 'Clean Sans',
    normalWeight: 400,
    boldWeight: 700,
    supportsItalic: true,
  },
  {
    id: 'noto-sinhala',
    label: 'Noto Sans Sinhala',
    category: 'Sinhala & Unicode',
    primaryFamily: 'Noto Sans Sinhala',
    cssFamily: "'Noto Sans Sinhala', 'Noto Sans', 'Inter', sans-serif",
    previewSample: 'සිංහල • Abc',
    normalWeight: 400,
    boldWeight: 700,
    supportsItalic: false,
  },
  {
    id: 'montserrat',
    label: 'Montserrat',
    category: 'Geometric Sans',
    primaryFamily: 'Montserrat',
    cssFamily: "'Montserrat', 'Noto Sans Sinhala', 'Noto Sans', sans-serif",
    previewSample: 'Modern Sans',
    normalWeight: 400,
    boldWeight: 700,
    supportsItalic: true,
  },
  {
    id: 'playfair',
    label: 'Playfair Display',
    category: 'Editorial Serif',
    primaryFamily: 'Playfair Display',
    cssFamily: "'Playfair Display', 'Noto Sans Sinhala', 'Noto Sans', serif",
    previewSample: 'Editorial',
    normalWeight: 400,
    boldWeight: 700,
    supportsItalic: true,
  },
  {
    id: 'lora',
    label: 'Lora Serif',
    category: 'Classic Serif',
    primaryFamily: 'Lora',
    cssFamily: "'Lora', 'Noto Sans Sinhala', 'Noto Sans', serif",
    previewSample: 'Classic Book',
    normalWeight: 400,
    boldWeight: 700,
    supportsItalic: true,
  },
  {
    id: 'caveat',
    label: 'Caveat',
    category: 'Handwriting',
    primaryFamily: 'Caveat',
    cssFamily: "'Caveat', 'Noto Sans Sinhala', 'Noto Sans', cursive",
    previewSample: 'Handwritten',
    normalWeight: 500,
    boldWeight: 700,
    supportsItalic: false,
  },
  {
    id: 'dancing-script',
    label: 'Dancing Script',
    category: 'Brush Script',
    primaryFamily: 'Dancing Script',
    cssFamily: "'Dancing Script', 'Noto Sans Sinhala', 'Noto Sans', cursive",
    previewSample: 'Signature',
    normalWeight: 500,
    boldWeight: 700,
    supportsItalic: false,
  },
  {
    id: 'bebas-neue',
    label: 'Bebas Neue',
    category: 'Bold Display',
    primaryFamily: 'Bebas Neue',
    cssFamily: "'Bebas Neue', 'Noto Sans Sinhala', 'Noto Sans', sans-serif",
    previewSample: 'BOLD POSTER',
    normalWeight: 400,
    boldWeight: 400,
    supportsItalic: false,
  },
  {
    id: 'oswald',
    label: 'Oswald',
    category: 'Condensed',
    primaryFamily: 'Oswald',
    cssFamily: "'Oswald', 'Noto Sans Sinhala', 'Noto Sans', sans-serif",
    previewSample: 'CONDENSED',
    normalWeight: 500,
    boldWeight: 700,
    supportsItalic: false,
  },
  {
    id: 'abril-fatface',
    label: 'Abril Fatface',
    category: 'Heavy Display',
    primaryFamily: 'Abril Fatface',
    cssFamily: "'Abril Fatface', 'Noto Sans Sinhala', 'Noto Sans', serif",
    previewSample: 'Headline',
    normalWeight: 400,
    boldWeight: 400,
    supportsItalic: false,
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    category: 'Monospace',
    primaryFamily: 'JetBrains Mono',
    cssFamily: "'JetBrains Mono', 'Noto Sans Sinhala', 'Noto Sans', monospace",
    previewSample: '01:MONO',
    normalWeight: 400,
    boldWeight: 700,
    supportsItalic: true,
  },
  {
    id: 'noto-sans',
    label: 'Noto Sans Multi',
    category: 'Multilingual',
    primaryFamily: 'Noto Sans',
    cssFamily: "'Noto Sans', 'Noto Sans Sinhala', sans-serif",
    previewSample: 'Abc • Αβγ • देव',
    normalWeight: 400,
    boldWeight: 700,
    supportsItalic: false,
  },
];

const FONT_MAP = new Map<string, TextFontDefinition>(TEXT_FONTS.map((f) => [f.id, f]));

export function getTextFontDef(fontId?: string | null): TextFontDefinition {
  if (fontId && FONT_MAP.has(fontId)) {
    return FONT_MAP.get(fontId)!;
  }
  return TEXT_FONTS[0];
}

/**
 * Builds the CSS font descriptor used by Canvas 2D `ctx.font`.
 */
export function buildCanvasFontString(
  layer: Pick<TextLayer, 'fontId' | 'bold' | 'italic'>,
  fontSizePx: number
): string {
  const def = getTextFontDef(layer.fontId);
  const weight = layer.bold ? def.boldWeight : def.normalWeight;
  const style = layer.italic ? 'italic ' : '';
  const px = Math.max(1, fontSizePx);
  return `${style}${weight} ${px.toFixed(2)}px ${def.cssFamily}`;
}

/**
 * Ensures bundled offline font faces referenced by `layers` (or all fonts if omitted)
 * are decoded in `document.fonts` before offscreen Canvas 2D export/thumbnail drawing.
 */
export async function ensureBundledFontsLoaded(
  layers?: Pick<TextLayer, 'fontId' | 'bold' | 'italic' | 'text'>[] | null
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts?.load) {
    return;
  }

  const fontIdsToLoad = new Set<string>(['noto-sinhala', 'noto-sans']);
  if (Array.isArray(layers) && layers.length > 0) {
    layers.forEach((layer) => {
      if (layer?.fontId) fontIdsToLoad.add(layer.fontId);
    });
  } else {
    TEXT_FONTS.forEach((f) => fontIdsToLoad.add(f.id));
  }

  const promises: Promise<unknown>[] = [];
  fontIdsToLoad.forEach((id) => {
    const def = getTextFontDef(id);
    const weights = Array.from(new Set([def.normalWeight, def.boldWeight]));
    weights.forEach((w) => {
      const sample = id === 'noto-sinhala' ? 'සිංහල' : 'Abc';
      promises.push(
        document.fonts
          .load(`${w} 32px '${def.primaryFamily}'`, sample)
          .catch(() => undefined)
      );
      if (def.supportsItalic) {
        promises.push(
          document.fonts
            .load(`italic ${w} 32px '${def.primaryFamily}'`, sample)
            .catch(() => undefined)
        );
      }
    });
  });

  await Promise.all(promises);
  if (document.fonts.ready) {
    await document.fonts.ready.catch(() => undefined);
  }
}
