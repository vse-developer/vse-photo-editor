# VSE Photo Editor

Non-destructive mobile-first photo editor built with React, TypeScript, Vite, WebGL shaders, and IndexedDB persistence.

## Features

- **Photo Library & Organization**: Multi-photo browser import, IndexedDB storage, albums, search, sort, star ratings, pick/reject flags, and batch selection tools (flag, rate, add to album, copy/paste edits, batch delete, batch export).
- **Wide Format Support**: Decodes standard browser formats (JPG, PNG, WebP) as well as RAW (CR2, CR3, NEF, ARW, DNG, ORF, RW2, RAF via LibRaw WASM), HEIC/HEIF, TIFF/DNG, and PSD files.
- **Non-Destructive Adjustments**:
  - **Light**: Exposure, Brightness, Contrast, Highlights, Shadows, Whites, Blacks, plus Auto Tone.
  - **Color**: Temperature, Tint, Vibrance, Saturation, WB selector & eyedropper loupe, HSL Color Mixer (8 color bands), Tone Curve (RGB / Red / Green / Blue), and Color Grading (Shadows / Midtones / Highlights wheels + Balance & Blending).
  - **Detail & Effects**: Sharpening (Amount, Radius, Detail), Noise Reduction (Luminance, Color), Vignette, Clarity, Dehaze, and Grain.
  - **Local Tools**: Linear Gradient, Radial Gradient, and Brush Masks (up to 5 masks), plus Heal/Clone Spot Removal.
  - **Geometry & Inspection**: Aspect-ratio Crop, 90° Rotation, Flip, Straighten, Live Histogram with shadow/highlight clipping overlays, Before/After comparison, and Pinch/Wheel/Loupe Zoom.
- **Presets, Snapshots & History**: Built-in and custom presets with live previews, named Snapshots, and 60-step Undo/Redo history.
- **Export & Backup**: Single and batch export (JPG, PNG, WebP) with configurable quality and max dimension, plus full JSON and streaming ZIP library backups and tolerant restore.

## Development

```bash
npm install
npm run dev
```

Runs the Vite development server on port `3000`.

## Scripts

- `npm run dev` — Start development server on `0.0.0.0:3000`
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview production build on `0.0.0.0:3000`
