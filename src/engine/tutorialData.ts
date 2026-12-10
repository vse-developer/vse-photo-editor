/**
 * VSE Photo Editor — Interactive First-Run Tutorial Definition
 *
 * Offline-only 22-step English walkthrough covering Library, Search by Content, Editor tools,
 * Perspective Fix, Quick Actions, Suggested Presets, Lens Blur, Portrait Retouch, AI Masking, Undo/History/Apply, Export, Backup/Restore, and Google Drive sync.
 */

export const TUTORIAL_DONE_STORAGE_KEY = 'vse_tutorial_done';

export interface TutorialStepDef {
  id: string;
  /** Value matched against `[data-tutorial="..."]` in the active layout, or null for centered modal step. */
  target: string | null;
  /** Optional fallback `[data-tutorial="..."]` selector if primary target is absent (e.g. empty library). */
  fallbackTarget?: string;
  title: string;
  body: string;
  /** Displayed inside a thank-you badge on the final step. */
  thankYou?: string;
}

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: 'welcome',
    target: null,
    title: 'Welcome to VSE Photo Editor',
    body: 'Edit your photos non-destructively right on your device — 100% free, works offline, and exports with zero watermarks.',
  },
  {
    id: 'import',
    target: 'import',
    title: 'Import a Photo',
    body: 'Tap Import to choose photos from your gallery, camera, or files. Supports JPEG, PNG, WebP, AVIF, HEIC, TIFF, PSD, and RAW/DNG.',
  },
  {
    id: 'library',
    target: 'library',
    fallbackTarget: 'library-fallback',
    title: 'Photo Library',
    body: 'Organize photos cleanly with 5-star ratings, pick/reject flags, custom albums, sorting, and instant search & filters.',
  },
  {
    id: 'search-by-content',
    target: 'search-by-content',
    fallbackTarget: 'library-fallback',
    title: 'Search by Content (On-Device)',
    body: 'Find photos by typing words like dog, beach, sunset, or dark — or tap Scan library and tag chips to filter without ever uploading photos.',
  },
  {
    id: 'preview',
    target: 'preview',
    title: 'Preview Area & Zoom',
    body: 'Pinch to zoom, drag to pan, double-tap between Fit and 100%, or use the floating mini-toolbar (top bar on tablet/desktop) for Fit, Fill, 100%, Compare, and Star ratings.',
  },
  {
    id: 'light',
    target: 'light',
    title: 'Light Panel',
    body: 'Dial in Exposure, Contrast, Highlights, Shadows, Whites, and Blacks. Double-tap any slider name anytime to reset it to 0.',
  },
  {
    id: 'color',
    target: 'color',
    title: 'Color, WB Eyedropper & Auto',
    body: 'Adjust Temperature, Tint, Vibrance, and Saturation, tap a neutral gray area with the WB eyedropper, or hit Auto in Light to balance tone.',
  },
  {
    id: 'crop-geometry',
    target: 'crop-geometry',
    title: 'Crop & Geometry',
    body: 'Pick aspect ratios (1:1, 4:5, 16:9, or custom), rotate 90°, flip, and straighten crooked horizons smoothly in Geometry.',
  },
  {
    id: 'perspective-fix',
    target: 'perspective-fix',
    title: 'Perspective Fix',
    body: 'Fix tilted buildings and horizons using Vertical, Horizontal, Rotate, Aspect, Scale, and Offset sliders — or tap Auto Upright / Guided lines inside Geometry.',
  },
  {
    id: 'presets',
    target: 'presets',
    title: 'Presets',
    body: 'Try built-in one-tap looks or tap Save as preset to store your own custom style and reuse it across multiple photos.',
  },
  {
    id: 'suggested-presets',
    target: 'suggested-presets',
    title: 'Suggested Presets',
    body: 'See smart preset picks matched to your photo’s lighting, colors, and content — adjust Amount or tap Refresh after editing.',
  },
  {
    id: 'hsl-curve',
    target: 'hsl-curve',
    title: 'HSL & Tone Curve',
    body: 'Fine-tune Hue, Saturation, and Luminance for 8 color ranges, or sculpt contrast and RGB channels on the interactive Tone Curve.',
  },
  {
    id: 'masks-spots',
    target: 'masks-spots',
    title: 'Masks & Heal',
    body: 'Apply Linear, Radial, and Brush masks to edit just part of a photo, and use Heal (spot removal) to remove dust or blemishes.',
  },
  {
    id: 'ai-masking',
    target: 'ai-masking',
    title: 'AI Masking (100% On-Device)',
    body: 'One-tap auto-select Subject, Background, Sky, People, Skin, or Tap to Select an object — runs privately in your browser with refine brushes, Edge Smooth, and mask combining.',
  },
  {
    id: 'detail-effects-grading',
    target: 'detail-effects-grading',
    title: 'Detail, Effects & Grading',
    body: 'Crisp up Texture, Clarity, Dehaze, Sharpening, and Noise Reduction — plus add Vignette, Film Grain, and 3-way Color Grading.',
  },
  {
    id: 'undo-history-apply',
    target: 'undo-history-apply',
    title: 'Undo, History, Snapshots & Apply',
    body: 'Step back/forward with Undo & Redo, jump anywhere in History, save Snapshots, and tap Apply (✓) to commit a tool and close its panel.',
  },
  {
    id: 'text',
    target: 'text',
    title: 'Text Tool',
    body: 'Add multi-line text layers with bundled offline fonts, colors, outlines, shadows, and background boxes — drag, pinch, or rotate on the photo.',
  },
  {
    id: 'lens-blur',
    target: 'lens-blur',
    title: 'Lens Blur & Bokeh',
    body: 'Blur backgrounds smoothly with Radial, Linear, or Brush focus zones — pick Gaussian or shaped Bokeh circles, hexagons, hearts, or stars with Depth Hint.',
  },
  {
    id: 'retouch',
    target: 'retouch',
    title: 'Portrait Retouch (On-Device)',
    body: 'Smooth skin naturally while preserving pores, remove blemishes, reduce dark circles, brighten eyes, whiten teeth, tint lips, and adjust face light or contour — 100% privately on your device.',
  },
  {
    id: 'export',
    target: 'export',
    title: 'Export & Batch Export',
    body: 'Save full-resolution JPEG, PNG, WebP, TIFF, or PSD photos with no watermark, or select multiple shots in the Library for batch export.',
  },
  {
    id: 'quick-actions',
    target: 'quick-actions',
    title: 'Quick Actions',
    body: 'Tap Quick Actions (or Auto Enhance in the top bar) to apply one-tap smart looks like Brighten, Fix Dark Photo, Dramatic, or Black & White, and adjust Intensity.',
  },
  {
    id: 'backup-finish',
    target: 'backup-finish',
    title: 'Backup & Google Drive Sync',
    body: 'Export local Backup/Restore files anytime, or optionally sign in with Google in Settings — your edits and originals stay strictly in your own Google Drive.',
    thankYou: 'Thank you for editing with VSE Photo Editor — by VSE DEVELOPER.',
  },
];
