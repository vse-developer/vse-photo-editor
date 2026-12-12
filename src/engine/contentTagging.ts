import type { ImageClassifier } from '@mediapipe/tasks-vision';
import type { PhotoRecord, PhotoTagItem } from '../types/editor';
import { AI_MODEL_CACHE_NAME } from './aiMasking';
import { runSyncWithQuietTfliteLogs, runWithQuietTfliteLogs } from './mediapipeQuiet';

export const CONTENT_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/float32/latest/efficientnet_lite0.tflite';
export const CONTENT_MODEL_APPROX_BYTES = 4815000;
const MEDIAPIPE_WASM_BASE = './vendor/mediapipe/wasm';

export const CONTENT_SEMANTIC_TAGS = [
  'person',
  'people',
  'face',
  'dog',
  'cat',
  'car',
  'food',
  'flower',
  'tree',
  'mountain',
  'beach',
  'sea',
  'sky',
  'sunset',
  'building',
  'city',
  'night',
  'indoor',
  'outdoor',
  'document',
  'text',
] as const;

export const CONTENT_COLOR_TAGS = [
  'red',
  'blue',
  'green',
  'warm',
  'cool',
  'dark',
  'bright',
  'black & white',
] as const;

export interface ContentTagModelProgress {
  phase: 'checking' | 'downloading' | 'initializing';
  label: string;
  pct: number;
  firstTimeDownload: boolean;
}

export interface ClassifierCategoryLike {
  categoryName?: string;
  displayName?: string;
  score: number;
}

export interface PixelTagAnalysisResult {
  tags: PhotoTagItem[];
  isMonochrome: boolean;
  avgLum: number;
  avgSat: number;
  warmth: number;
  blueUpperRatio: number;
  warmUpperRatio: number;
  skinCenterRatio: number;
}

export interface ScanSinglePhotoResult {
  tags: PhotoTagItem[];
  modelUsed: boolean;
  modelError: string | null;
}

// =========================================================================
// TAG NORMALIZATION & LIBRARY AGGREGATION HELPERS
// =========================================================================

export function normalizeTagName(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
}

export function normalizePhotoTags(tags: unknown): PhotoTagItem[] {
  if (!Array.isArray(tags)) return [];
  const byName = new Map<string, PhotoTagItem>();
  for (let i = 0; i < tags.length; i += 1) {
    const item = tags[i];
    let tagName = '';
    let confidence = 0.85;
    let source: 'auto' | 'custom' = 'auto';
    if (typeof item === 'string') {
      tagName = item;
      confidence = 1;
      source = 'custom';
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      tagName = typeof obj.tag === 'string' ? obj.tag : '';
      confidence =
        typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
          ? obj.confidence
          : 0.8;
      source = obj.source === 'custom' ? 'custom' : 'auto';
    }
    const clean = normalizeTagName(tagName);
    if (!clean) continue;
    const clampedConf = Math.max(0, Math.min(1, Math.round(confidence * 100) / 100));
    const existing = byName.get(clean);
    if (!existing) {
      byName.set(clean, { tag: clean, confidence: clampedConf, source });
    } else {
      byName.set(clean, {
        tag: clean,
        confidence: Math.max(existing.confidence, clampedConf),
        source: existing.source === 'custom' || source === 'custom' ? 'custom' : 'auto',
      });
    }
  }
  return Array.from(byName.values()).sort((a, b) => {
    if ((a.source === 'custom') !== (b.source === 'custom')) {
      return a.source === 'custom' ? -1 : 1;
    }
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.tag.localeCompare(b.tag);
  });
}

export function mergeAutoAndCustomTags(
  existingTags: PhotoTagItem[] | undefined,
  freshAutoTags: PhotoTagItem[]
): PhotoTagItem[] {
  const customOnly = normalizePhotoTags(existingTags).filter((t) => t.source === 'custom');
  const nextAuto = freshAutoTags.map((t) => ({
    tag: normalizeTagName(t.tag),
    confidence: Math.max(0, Math.min(1, t.confidence)),
    source: 'auto' as const,
  }));
  return normalizePhotoTags([...customOnly, ...nextAuto]);
}

export function addCustomPhotoTag(
  existingTags: PhotoTagItem[] | undefined,
  rawTag: string
): PhotoTagItem[] {
  const clean = normalizeTagName(rawTag);
  const current = normalizePhotoTags(existingTags);
  if (!clean) return current;
  return normalizePhotoTags([
    ...current,
    { tag: clean, confidence: 1, source: 'custom' },
  ]);
}

export function removePhotoTag(
  existingTags: PhotoTagItem[] | undefined,
  tagToRemove: string
): PhotoTagItem[] {
  const needle = normalizeTagName(tagToRemove);
  return normalizePhotoTags(existingTags).filter((t) => t.tag !== needle);
}

export interface LibraryTagCount {
  tag: string;
  count: number;
}

export function collectTopLibraryTags(
  photos: PhotoRecord[],
  maxCount = 18
): LibraryTagCount[] {
  const counts = new Map<string, number>();
  for (let i = 0; i < photos.length; i += 1) {
    const tags = photos[i]?.tags;
    if (!Array.isArray(tags) || tags.length === 0) continue;
    const seenOnPhoto = new Set<string>();
    for (let j = 0; j < tags.length; j += 1) {
      const clean = normalizeTagName(tags[j]?.tag || '');
      if (!clean || seenOnPhoto.has(clean)) continue;
      seenOnPhoto.add(clean);
      counts.set(clean, (counts.get(clean) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag);
    })
    .slice(0, Math.max(1, maxCount));
}

// =========================================================================
// IMAGENET CATEGORY -> CONTENT TAG MAPPING
// =========================================================================

const SEMANTIC_KEYWORD_RULES: Array<{
  tag: (typeof CONTENT_SEMANTIC_TAGS)[number];
  keywords: string[];
  implies?: (typeof CONTENT_SEMANTIC_TAGS)[number][];
  boost?: number;
}> = [
  {
    tag: 'dog',
    keywords: [
      'dog', 'puppy', 'terrier', 'retriever', 'spaniel', 'shepherd', 'hound', 'poodle',
      'beagle', 'bulldog', 'boxer', 'collie', 'husky', 'malamute', 'chihuahua', 'pug',
      'corgi', 'dachshund', 'doberman', 'rottweiler', 'dalmatian', 'samoyed', 'pomeranian',
      'chow', 'shiba', 'mastiff', 'whippet', 'greyhound', 'schnauzer', 'setter', 'pointer',
      'basset', 'bluetick', 'borzoi', 'maltese', 'papillon', 'pekinese', 'kelpie', 'dingo',
    ],
  },
  {
    tag: 'cat',
    keywords: [
      'cat', 'kitten', 'tabby', 'persian cat', 'siamese cat', 'egyptian cat', 'tiger cat',
      'lynx', 'cougar',
    ],
  },
  {
    tag: 'person',
    implies: ['face'],
    keywords: [
      'person', 'man', 'woman', 'boy', 'girl', 'child', 'baby', 'portrait', 'groom',
      'bride', 'scuba diver', 'baseball player', 'basketball', 'soccer', 'swimmer',
      'skier', 'bikini', 'maillot', 'swimming trunks', 'academic gown', 'suit',
      'trench coat', 'lab coat', 'kimono', 'miniskirt', 'sweater', 'jersey',
      'jeans', 'wig', 'sunglass', 'sunglasses', 'cowboy hat', 'sombrero', 'bonnet',
      'military uniform', 'vestment', 'sarong', 'lipstick', 'face powder', 'feather boa',
    ],
  },
  {
    tag: 'people',
    implies: ['person'],
    keywords: ['crowd', 'audience', 'team', 'players', 'parade', 'wedding', 'marimba'],
  },
  {
    tag: 'car',
    implies: ['outdoor'],
    keywords: [
      'car', 'sedan', 'convertible', 'coupe', 'sports car', 'race car', 'racer',
      'minivan', 'cab', 'taxi', 'limousine', 'jeep', 'landrover', 'pickup',
      'beach wagon', 'Model T', 'model t', 'grille', 'car wheel', 'suv', 'van',
      'ambulance', 'police van', 'tow truck', 'fire engine',
    ],
  },
  {
    tag: 'food',
    keywords: [
      'food', 'pizza', 'burger', 'cheeseburger', 'hotdog', 'hot dog', 'sandwich', 'pasta',
      'spaghetti', 'carbonara', 'salad', 'soup', 'steak', 'meat loaf', 'burrito',
      'guacamole', 'sushi', 'ramen', 'noodle', 'rice', 'cake', 'cupcake', 'pie', 'ice cream',
      'ice lolly', 'dough', 'bread', 'bagel', 'pretzel', 'croissant', 'waffle', 'pancake',
      'chocolate', 'trifle', 'coffee', 'espresso', 'cup', 'mug', 'wine', 'beer',
      'fruit', 'apple', 'banana', 'orange', 'lemon', 'strawberry', 'pineapple', 'mango',
      'grape', 'broccoli', 'cauliflower', 'mushroom', 'pepper', 'tomato', 'corn',
      'plate', 'restaurant', 'dining table', 'menu', 'bakery', 'grocery', 'confectionery',
    ],
  },
  {
    tag: 'flower',
    keywords: [
      'flower', 'daisy', 'rose', 'sunflower', 'tulip', 'orchid', 'lily', 'lotus',
      'poppy', 'dandelion', 'hibiscus', 'marigold', 'bouquet', 'vase', 'blossom',
      'hip', 'rapeseed', 'yellow lady', 'cardoon',
    ],
  },
  {
    tag: 'tree',
    implies: ['outdoor'],
    keywords: [
      'tree', 'forest', 'woodland', 'woods', 'pine', 'oak', 'maple', 'palm', 'willow',
      'birch', 'park', 'jungle', 'rainforest', 'botanical', 'orchard', 'acorn', 'leaf',
      'buckeye', 'fungus',
    ],
  },
  {
    tag: 'mountain',
    implies: ['outdoor', 'sky'],
    keywords: [
      'mountain', 'alp', 'peak', 'summit', 'cliff', 'ridge', 'volcano', 'glacier',
      'valley', 'canyon', 'hill', 'promontory', 'highland', 'rocky',
    ],
  },
  {
    tag: 'beach',
    implies: ['outdoor', 'sea'],
    keywords: [
      'beach', 'seashore', 'coast', 'sandbar', 'shoreline', 'dunes', 'tropical',
      'boardwalk', 'sandcastle',
    ],
  },
  {
    tag: 'sea',
    implies: ['outdoor'],
    keywords: [
      'sea', 'ocean', 'waves', 'surf', 'lakeside', 'lake', 'bay', 'harbor', 'pier',
      'lighthouse', 'sailboat', 'catamaran', 'trimaran', 'yacht', 'speedboat', 'canoe',
      'kayak', 'liner', 'aircraft carrier', 'coral reef', 'breakwater', 'dock',
    ],
  },
  {
    tag: 'sunset',
    implies: ['sky', 'outdoor'],
    keywords: ['sunset', 'sunrise', 'dusk', 'dawn', 'twilight', 'golden hour', 'horizon'],
  },
  {
    tag: 'sky',
    implies: ['outdoor'],
    keywords: [
      'sky', 'cloud', 'airliner', 'airship', 'balloon', 'kite', 'paraglider',
      'parachute', 'windmill', 'kite', 'wing',
    ],
  },
  {
    tag: 'building',
    keywords: [
      'building', 'house', 'home', 'castle', 'palace', 'monastery', 'church',
      'cathedral', 'mosque', 'temple', 'dome', 'arch', 'tower', 'bell cote', 'barn',
      'cabin', 'boathouse', 'greenhouse', 'library', 'theatre', 'cinema', 'museum',
      'obelisk', 'triumphal arch', 'patio', 'porch', 'roof', 'window shade',
    ],
  },
  {
    tag: 'city',
    implies: ['building', 'outdoor'],
    keywords: [
      'city', 'skyscraper', 'downtown', 'streetcar', 'trolleybus', 'traffic light',
      'street sign', 'crosswalk', 'bridge', 'viaduct', 'suspension bridge', 'steel arch bridge',
      'fountain', 'plaza', 'urban', 'alley', 'neon', 'shop', 'storefront', 'restaurant',
    ],
  },
  {
    tag: 'night',
    keywords: [
      'night', 'spotlight', 'stage', 'candle', 'lantern', 'jack-o-lantern', 'fireworks',
      'volcano', 'torch', 'streetlamp',
    ],
  },
  {
    tag: 'indoor',
    keywords: [
      'indoor', 'room', 'living room', 'bedroom', 'kitchen', 'bathroom', 'office',
      'desk', 'studio couch', 'sofa', 'chair', 'armchair', 'rocking chair', 'bookcase',
      'wardrobe', 'bed', 'four-poster', 'dining table', 'lampshade', 'table lamp',
      'television', 'home theater', 'refrigerator', 'microwave', 'oven', 'toaster',
      'bathtub', 'washbasin', 'toilet', 'piano', 'grand piano', 'upright',
    ],
  },
  {
    tag: 'outdoor',
    keywords: [
      'outdoor', 'park bench', 'picket fence', 'stone wall', 'rail fence', 'garden',
      'meadow', 'pasture', 'cornfield', 'valley', 'alp', 'seashore', 'lakeside',
      'waterfall', 'geyser', 'street', 'highway', 'trail', 'mountain', 'cliff',
    ],
  },
  {
    tag: 'document',
    implies: ['text'],
    keywords: [
      'document', 'paper', 'envelope', 'notebook', 'binder', 'file', 'letter',
      'menu', 'book jacket', 'comic book', 'newspaper', 'magazine', 'crossword',
      'scoreboard', 'web site', 'packet', 'carton', 'rule',
    ],
  },
  {
    tag: 'text',
    keywords: [
      'text', 'sign', 'street sign', 'traffic sign', 'billboard', 'poster',
      'label', 'typewriter', 'keyboard', 'laptop', 'monitor', 'screen', 'notebook computer',
      'digital clock', 'analog clock', 'bookshop',
    ],
  },
];

function containsKeywordWholeOrPhrase(text: string, kw: string): boolean {
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`(^|[^a-z0-9])${escaped}(s|es)?($|[^a-z0-9])`, 'i');
  return rx.test(text);
}

export function mapClassifierLabelsToSemanticTags(
  categories: ClassifierCategoryLike[]
): PhotoTagItem[] {
  const bestScoreByTag = new Map<string, number>();

  const recordScore = (tag: string, score: number) => {
    if (score < 0.08) return;
    const prev = bestScoreByTag.get(tag) || 0;
    if (score > prev) {
      bestScoreByTag.set(tag, Math.min(0.99, Math.round(score * 100) / 100));
    }
  };

  for (let i = 0; i < categories.length; i += 1) {
    const cat = categories[i];
    const score = Number(cat?.score) || 0;
    if (score < 0.06) continue;
    const combinedLabel = `${cat.categoryName || ''} ${cat.displayName || ''}`
      .toLowerCase()
      .replace(/_/g, ' ')
      .trim();
    if (!combinedLabel) continue;

    for (let r = 0; r < SEMANTIC_KEYWORD_RULES.length; r += 1) {
      const rule = SEMANTIC_KEYWORD_RULES[r];
      let matched = false;
      for (let k = 0; k < rule.keywords.length; k += 1) {
        if (containsKeywordWholeOrPhrase(combinedLabel, rule.keywords[k])) {
          matched = true;
          break;
        }
      }
      if (matched) {
        const s = Math.min(0.99, score + (rule.boost || 0));
        recordScore(rule.tag, s);
        if (rule.implies) {
          for (let m = 0; m < rule.implies.length; m += 1) {
            recordScore(rule.implies[m], Math.max(0.35, s * 0.78));
          }
        }
      }
    }
  }

  return Array.from(bestScoreByTag.entries())
    .map(([tag, confidence]) => ({ tag, confidence, source: 'auto' as const }))
    .sort((a, b) => b.confidence - a.confidence);
}

// =========================================================================
// FAST PIXEL & COLOR ANALYSIS (WORKS 100% OFFLINE WITH ZERO MODELS)
// =========================================================================

export function analyzeImageDataColorAndToneTags(
  data: Uint8ClampedArray,
  width: number,
  height: number
): PixelTagAnalysisResult {
  const totalPixels = Math.max(1, width * height);
  let sumLum = 0;
  let sumSat = 0;
  let sumWarmth = 0;
  let lowSatCount = 0;
  let darkCount = 0;
  let brightCount = 0;
  let redCount = 0;
  let greenCount = 0;
  let blueCount = 0;
  let blueUpperCount = 0;
  let warmUpperCount = 0;
  let upperPixels = 0;
  let skinCenterCount = 0;
  let centerPixels = 0;

  const upperLimitY = Math.max(1, Math.floor(height * 0.42));
  const cxMin = Math.floor(width * 0.22);
  const cxMax = Math.ceil(width * 0.78);
  const cyMin = Math.floor(height * 0.14);
  const cyMax = Math.ceil(height * 0.78);

  for (let y = 0; y < height; y += 1) {
    const isUpper = y < upperLimitY;
    const isCenterY = y >= cyMin && y <= cyMax;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const r = data[idx] / 255;
      const g = data[idx + 1] / 255;
      const b = data[idx + 2] / 255;

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const delta = maxC - minC;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const sat = maxC > 0.001 ? delta / maxC : 0;

      sumLum += lum;
      sumSat += sat;
      sumWarmth += r - b;

      if (delta < 0.07) lowSatCount += 1;
      if (lum < 0.2) darkCount += 1;
      if (lum > 0.78) brightCount += 1;

      // Hue buckets for clear color presence
      if (sat > 0.2 && maxC > 0.14) {
        let hue = 0;
        if (delta > 0.0001) {
          if (maxC === r) hue = ((g - b) / delta) % 6;
          else if (maxC === g) hue = (b - r) / delta + 2;
          else hue = (r - g) / delta + 4;
          hue *= 60;
          if (hue < 0) hue += 360;
        }
        if (hue <= 22 || hue >= 332) {
          redCount += 1;
        } else if (hue >= 75 && hue <= 165) {
          greenCount += 1;
        } else if (hue >= 188 && hue <= 255) {
          blueCount += 1;
          if (isUpper && sat > 0.18 && lum > 0.25) blueUpperCount += 1;
        }
        if (isUpper && hue >= 10 && hue <= 52 && sat > 0.32 && lum > 0.26) {
          warmUpperCount += 1;
        }
      }

      if (isUpper) upperPixels += 1;

      if (isCenterY && x >= cxMin && x <= cxMax) {
        centerPixels += 1;
        const r255 = data[idx];
        const g255 = data[idx + 1];
        const b255 = data[idx + 2];
        // Clean empirical skin chroma heuristic
        if (
          r255 > 80 &&
          g255 > 45 &&
          b255 > 25 &&
          r255 > g255 &&
          r255 > b255 &&
          r255 - g255 >= 10 &&
          r255 - b255 >= 20 &&
          r255 - minC * 255 > 15 &&
          sat < 0.68
        ) {
          skinCenterCount += 1;
        }
      }
    }
  }

  const avgLum = sumLum / totalPixels;
  const avgSat = sumSat / totalPixels;
  const warmth = sumWarmth / totalPixels;
  const monoRatio = lowSatCount / totalPixels;
  const isMonochrome = monoRatio > 0.9 || avgSat < 0.065;
  const redShare = redCount / totalPixels;
  const greenShare = greenCount / totalPixels;
  const blueShare = blueCount / totalPixels;
  const blueUpperRatio = upperPixels > 0 ? blueUpperCount / upperPixels : 0;
  const warmUpperRatio = upperPixels > 0 ? warmUpperCount / upperPixels : 0;
  const skinCenterRatio = centerPixels > 0 ? skinCenterCount / centerPixels : 0;

  const tags: PhotoTagItem[] = [];
  if (isMonochrome) {
    tags.push({
      tag: 'black & white',
      confidence: Math.min(0.98, Math.round((0.75 + monoRatio * 0.23) * 100) / 100),
      source: 'auto',
    });
  } else {
    if (redShare >= 0.1) {
      tags.push({
        tag: 'red',
        confidence: Math.min(0.95, Math.round((0.55 + redShare * 0.9) * 100) / 100),
        source: 'auto',
      });
    }
    if (blueShare >= 0.12) {
      tags.push({
        tag: 'blue',
        confidence: Math.min(0.95, Math.round((0.55 + blueShare * 0.85) * 100) / 100),
        source: 'auto',
      });
    }
    if (greenShare >= 0.12) {
      tags.push({
        tag: 'green',
        confidence: Math.min(0.95, Math.round((0.55 + greenShare * 0.85) * 100) / 100),
        source: 'auto',
      });
    }
    if (warmth >= 0.065) {
      tags.push({
        tag: 'warm',
        confidence: Math.min(0.94, Math.round((0.6 + warmth * 1.1) * 100) / 100),
        source: 'auto',
      });
    } else if (warmth <= -0.045) {
      tags.push({
        tag: 'cool',
        confidence: Math.min(0.94, Math.round((0.6 + Math.abs(warmth) * 1.1) * 100) / 100),
        source: 'auto',
      });
    }
  }

  const darkRatio = darkCount / totalPixels;
  const brightRatio = brightCount / totalPixels;
  if (avgLum < 0.26 || darkRatio > 0.62) {
    tags.push({
      tag: 'dark',
      confidence: Math.min(0.96, Math.round((0.62 + darkRatio * 0.34) * 100) / 100),
      source: 'auto',
    });
  } else if (avgLum > 0.68 || brightRatio > 0.45) {
    tags.push({
      tag: 'bright',
      confidence: Math.min(0.96, Math.round((0.62 + brightRatio * 0.34) * 100) / 100),
      source: 'auto',
    });
  }

  return {
    tags,
    isMonochrome,
    avgLum,
    avgSat,
    warmth,
    blueUpperRatio,
    warmUpperRatio,
    skinCenterRatio,
  };
}

// =========================================================================
// LAZY MEDIAPIPE IMAGE CLASSIFIER WITH CACHE STORAGE + OFFLINE SUPPORT
// =========================================================================

type VisionModule = typeof import('@mediapipe/tasks-vision');

let visionModulePromise: Promise<VisionModule> | null = null;
let wasmFilesetPromise: Promise<unknown> | null = null;
let classifierPromise: Promise<ImageClassifier> | null = null;

async function getVisionModule(): Promise<VisionModule> {
  if (!visionModulePromise) {
    visionModulePromise = import('@mediapipe/tasks-vision').catch((err) => {
      visionModulePromise = null;
      throw err;
    });
  }
  return visionModulePromise;
}

async function getWasmFileset(): Promise<unknown> {
  if (!wasmFilesetPromise) {
    wasmFilesetPromise = (async () => {
      const vision = await getVisionModule();
      return runWithQuietTfliteLogs(() =>
        vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_BASE)
      );
    })().catch((err) => {
      wasmFilesetPromise = null;
      throw err;
    });
  }
  return wasmFilesetPromise;
}

export async function isContentModelCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(AI_MODEL_CACHE_NAME);
    const match = await cache.match(CONTENT_MODEL_URL);
    return Boolean(match && match.ok);
  } catch {
    return false;
  }
}

async function fetchContentModelBuffer(
  onDownloadProgress?: (loaded: number, total: number, fromCache: boolean) => void
): Promise<Uint8Array> {
  const cache =
    typeof caches !== 'undefined'
      ? await caches.open(AI_MODEL_CACHE_NAME).catch(() => null)
      : null;

  if (cache) {
    const cached = await cache.match(CONTENT_MODEL_URL).catch(() => null);
    if (cached && cached.ok) {
      const buf = await cached.arrayBuffer();
      onDownloadProgress?.(buf.byteLength, buf.byteLength || CONTENT_MODEL_APPROX_BYTES, true);
      return new Uint8Array(buf);
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Offline: connect once to download the on-device tagging model (~4.8 MB). After that, auto-tagging works offline.'
    );
  }

  let response: Response;
  try {
    response = await fetch(CONTENT_MODEL_URL, { mode: 'cors', cache: 'default' });
  } catch {
    throw new Error(
      'Could not download the on-device AI tagging model. Check your connection and try again.'
    );
  }

  if (!response.ok) {
    throw new Error(`AI tagging model download failed (${response.status}).`);
  }

  const contentLength =
    Number(response.headers.get('content-length') || 0) || CONTENT_MODEL_APPROX_BYTES;
  const body = response.body;
  let bytes: Uint8Array;

  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        received += value.byteLength;
        onDownloadProgress?.(received, Math.max(contentLength, received), false);
      }
    }
    bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    const buf = await response.arrayBuffer();
    bytes = new Uint8Array(buf);
    onDownloadProgress?.(bytes.byteLength, bytes.byteLength, false);
  }

  if (cache) {
    try {
      const copyBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const cacheRes = new Response(copyBuf as ArrayBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(bytes.byteLength),
        },
      });
      await cache.put(CONTENT_MODEL_URL, cacheRes);
    } catch {
      // Cache quota issue; model still works in memory
    }
  }

  return bytes;
}

async function getOrCreateImageClassifier(
  onProgress?: (progress: ContentTagModelProgress) => void
): Promise<ImageClassifier> {
  if (classifierPromise) return classifierPromise;

  classifierPromise = (async () => {
    const alreadyCached = await isContentModelCached();
    const firstTime = !alreadyCached;

    onProgress?.({
      phase: alreadyCached ? 'checking' : 'downloading',
      label: alreadyCached
        ? 'Loading cached AI tagging model…'
        : 'Downloading AI model, first time only (~4.8 MB)…',
      pct: alreadyCached ? 40 : 4,
      firstTimeDownload: firstTime,
    });

    const [vision, fileset, modelBuffer] = await Promise.all([
      getVisionModule(),
      getWasmFileset(),
      fetchContentModelBuffer((loaded, total, fromCache) => {
        if (!fromCache && total > 0) {
          const pct = Math.min(88, Math.max(5, Math.round((loaded / total) * 85)));
          onProgress?.({
            phase: 'downloading',
            label: `Downloading AI model, first time only (${pct}%)…`,
            pct,
            firstTimeDownload: true,
          });
        }
      }),
    ]);

    onProgress?.({
      phase: 'initializing',
      label: 'Starting on-device AI tagger…',
      pct: 94,
      firstTimeDownload: firstTime,
    });

    const classifier = await runWithQuietTfliteLogs(() =>
      vision.ImageClassifier.createFromOptions(fileset as never, {
        baseOptions: {
          modelAssetBuffer: modelBuffer,
        },
        maxResults: 12,
        scoreThreshold: 0.06,
        runningMode: 'IMAGE',
      })
    );

    onProgress?.({
      phase: 'initializing',
      label: 'On-device AI tagger ready',
      pct: 100,
      firstTimeDownload: firstTime,
    });

    return classifier;
  })().catch((err) => {
    classifierPromise = null;
    throw err;
  });

  return classifierPromise;
}

// =========================================================================
// THUMBNAIL DECODING & CONTENT TAGGING PIPELINE
// =========================================================================

async function blobToSmallAnalysisCanvas(
  blob: Blob,
  maxEdge = 224
): Promise<HTMLCanvasElement | null> {
  if (!blob || typeof document === 'undefined') return null;
  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  let imgEl: HTMLImageElement | null = null;

  try {
    let sw = 0;
    let sh = 0;
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(blob);
        sw = bitmap.width;
        sh = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      objectUrl = URL.createObjectURL(blob);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to decode thumbnail'));
        img.src = objectUrl!;
      });
      sw = imgEl.naturalWidth || imgEl.width;
      sh = imgEl.naturalHeight || imgEl.height;
    }

    if (!sw || !sh) return null;
    const scale = Math.min(1, maxEdge / Math.max(sw, sh));
    const tw = Math.max(24, Math.round(sw * scale));
    const th = Math.max(24, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage((bitmap || imgEl)!, 0, 0, tw, th);
    return canvas;
  } catch {
    return null;
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function analyzeCanvasForContentTags(
  canvas: HTMLCanvasElement,
  options?: {
    useAiModel?: boolean;
    onModelProgress?: (progress: ContentTagModelProgress) => void;
  }
): Promise<ScanSinglePhotoResult> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
    return { tags: [], modelUsed: false, modelError: null };
  }

  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const pixelAnalysis = analyzeImageDataColorAndToneTags(imgData.data, w, h);

  let semanticTags: PhotoTagItem[] = [];
  let modelUsed = false;
  let modelError: string | null = null;

  if (options?.useAiModel !== false) {
    try {
      const classifier = await getOrCreateImageClassifier(options?.onModelProgress);
      const result = runSyncWithQuietTfliteLogs(() => classifier.classify(canvas));
      const categories = result.classifications?.[0]?.categories || [];
      semanticTags = mapClassifierLabelsToSemanticTags(categories);
      modelUsed = true;
    } catch (err) {
      modelError =
        err instanceof Error
          ? err.message
          : 'Could not load AI tagging model. Color tags still work offline.';
    }
  }

  // Pixel heuristics reinforce sky, sunset, night, and face when clear
  const combined = [...semanticTags, ...pixelAnalysis.tags];
  const hasTag = (t: string) => combined.some((x) => x.tag === t);

  if (pixelAnalysis.blueUpperRatio > 0.28 && !hasTag('sky')) {
    combined.push({
      tag: 'sky',
      confidence: Math.min(0.86, Math.round((0.52 + pixelAnalysis.blueUpperRatio * 0.45) * 100) / 100),
      source: 'auto',
    });
    if (!hasTag('outdoor')) {
      combined.push({ tag: 'outdoor', confidence: 0.68, source: 'auto' });
    }
  }

  if (pixelAnalysis.warmUpperRatio > 0.25 && pixelAnalysis.warmth > 0.08 && !hasTag('sunset')) {
    combined.push({
      tag: 'sunset',
      confidence: Math.min(0.84, Math.round((0.5 + pixelAnalysis.warmUpperRatio * 0.5) * 100) / 100),
      source: 'auto',
    });
    if (!hasTag('sky')) {
      combined.push({ tag: 'sky', confidence: 0.7, source: 'auto' });
    }
    if (!hasTag('outdoor')) {
      combined.push({ tag: 'outdoor', confidence: 0.72, source: 'auto' });
    }
  }

  if (pixelAnalysis.avgLum < 0.16 && !hasTag('night') && !hasTag('indoor')) {
    combined.push({ tag: 'night', confidence: 0.65, source: 'auto' });
  }

  if (pixelAnalysis.skinCenterRatio > 0.2 && !hasTag('person')) {
    combined.push({ tag: 'person', confidence: 0.64, source: 'auto' });
    if (!hasTag('face')) {
      combined.push({ tag: 'face', confidence: 0.58, source: 'auto' });
    }
  }

  return {
    tags: normalizePhotoTags(combined),
    modelUsed,
    modelError,
  };
}

export async function scanPhotoBlobForContentTags(
  blob: Blob,
  options?: {
    useAiModel?: boolean;
    onModelProgress?: (progress: ContentTagModelProgress) => void;
  }
): Promise<ScanSinglePhotoResult> {
  const canvas = await blobToSmallAnalysisCanvas(blob, 224);
  if (!canvas) {
    return { tags: [], modelUsed: false, modelError: null };
  }
  try {
    return await analyzeCanvasForContentTags(canvas, options);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

// =========================================================================
// NON-BLOCKING BACKGROUND BATCH SCANNER WITH PAUSE / RESUME / CANCEL
// =========================================================================

export interface BackgroundScanProgress {
  scanned: number;
  total: number;
  currentPhotoName: string;
  paused: boolean;
}

export interface BackgroundScanCallbacks {
  loadPhotoBlob: (photo: PhotoRecord) => Promise<Blob | null>;
  savePhotoTags: (photoId: string, tags: PhotoTagItem[], scannedAt: number) => Promise<void>;
  shouldSkipPhoto?: (photo: PhotoRecord) => boolean;
  onProgress?: (progress: BackgroundScanProgress) => void;
  onModelProgress?: (progress: ContentTagModelProgress | null) => void;
  onModelError?: (message: string) => void;
  onBatchCommitted?: () => void;
  isPaused?: () => boolean;
  isCancelled?: () => boolean;
}

function waitForIdleOrPacing(ms = 24): Promise<void> {
  return new Promise((resolve) => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    window.setTimeout(() => {
      if (typeof win.requestIdleCallback === 'function') {
        win.requestIdleCallback(() => resolve(), { timeout: 120 });
      } else {
        window.requestAnimationFrame(() => resolve());
      }
    }, ms);
  });
}

export async function runBackgroundLibraryTagScan(
  photos: PhotoRecord[],
  callbacks: BackgroundScanCallbacks
): Promise<{
  scannedCount: number;
  cancelled: boolean;
  hadModelError: boolean;
}> {
  const queue = photos.filter((p) => {
    if (callbacks.shouldSkipPhoto && callbacks.shouldSkipPhoto(p)) return false;
    return !p.tagsScannedAt || p.tagsScannedAt <= 0;
  });

  const total = queue.length;
  if (total === 0) {
    return { scannedCount: 0, cancelled: false, hadModelError: false };
  }

  let scannedCount = 0;
  let aiModelBroken = false;
  let reportedModelError = false;
  let batchDirtyCount = 0;

  for (let i = 0; i < queue.length; i += 1) {
    if (callbacks.isCancelled?.()) {
      return { scannedCount, cancelled: true, hadModelError: reportedModelError };
    }

    while (callbacks.isPaused?.()) {
      callbacks.onProgress?.({
        scanned: scannedCount,
        total,
        currentPhotoName: queue[i].name || 'Paused',
        paused: true,
      });
      await new Promise((r) => window.setTimeout(r, 180));
      if (callbacks.isCancelled?.()) {
        return { scannedCount, cancelled: true, hadModelError: reportedModelError };
      }
    }

    const photo = queue[i];
    callbacks.onProgress?.({
      scanned: scannedCount,
      total,
      currentPhotoName: photo.name || `Photo ${i + 1}`,
      paused: false,
    });

    const blob = await callbacks.loadPhotoBlob(photo);
    if (blob) {
      const scanRes = await scanPhotoBlobForContentTags(blob, {
        useAiModel: !aiModelBroken,
        onModelProgress: (mp) => {
          callbacks.onModelProgress?.(mp.pct >= 100 ? null : mp);
        },
      });
      callbacks.onModelProgress?.(null);

      if (scanRes.modelError && !aiModelBroken) {
        aiModelBroken = true;
        reportedModelError = true;
        callbacks.onModelError?.(scanRes.modelError);
      }

      const mergedTags = mergeAutoAndCustomTags(photo.tags, scanRes.tags);
      // Only mark tagsScannedAt when model succeeded or offline pixel-only fallback completed;
      // if AI model explicitly errored, keep tagsScannedAt = 0 when user wants to retry online later,
      // while still saving color tags cleanly.
      const scannedTs = scanRes.modelUsed ? Date.now() : 0;
      await callbacks.savePhotoTags(photo.id, mergedTags, scannedTs);
      batchDirtyCount += 1;
    }

    scannedCount += 1;
    callbacks.onProgress?.({
      scanned: scannedCount,
      total,
      currentPhotoName: photo.name || '',
      paused: false,
    });

    if (batchDirtyCount >= 3 || i === queue.length - 1) {
      batchDirtyCount = 0;
      callbacks.onBatchCommitted?.();
    }

    await waitForIdleOrPacing(26);
  }

  return { scannedCount, cancelled: false, hadModelError: reportedModelError };
}
