/**
 * src/lib/avatars.ts
 * User Identity & Avatar System:
 * - 8 clean, minimal geometric preset avatars inspired by Discord's geometric emblem style.
 * - Crafted strictly using the 4 approved App Steps accents:
 *     Acid Lime (#C6F36B), Coral (#FF805D), Code Blue (#82B8FF), Lilac (#C5A5FF).
 * - ZERO emojis across the entire preset suite and metadata.
 * - Validation helper for unique @username (3-20 chars, lowercase, numbers, underscores).
 * - 30-day username change cooldown calculator.
 * - ArrayBuffer photo upload helper for Supabase Storage 'avatars' bucket.
 */

export interface PresetAvatarMeta {
  id: string;
  name: string;
  accentColor: string;
  backgroundColor: string;
}

export const PRESET_AVATARS: PresetAvatarMeta[] = [
  {
    id: 'preset:lime_orbit',
    name: 'Pink Blob Builder',
    accentColor: '#FF805D',
    backgroundColor: '#FFD166',
  },
  {
    id: 'preset:coral_spark',
    name: 'Blue Cap Coder',
    accentColor: '#82B8FF',
    backgroundColor: '#C5A5FF',
  },
  {
    id: 'preset:blue_prism',
    name: 'Mint Visor Hacker',
    accentColor: '#6EE7B7',
    backgroundColor: '#1E293B',
  },
  {
    id: 'preset:lilac_wave',
    name: 'Gold Shades Maker',
    accentColor: '#FFD166',
    backgroundColor: '#82B8FF',
  },
  {
    id: 'preset:lime_grid',
    name: 'Lilac Antenna Bot',
    accentColor: '#C5A5FF',
    backgroundColor: '#C6F36B',
  },
  {
    id: 'preset:coral_peak',
    name: 'Coral Beanie Sprinter',
    accentColor: '#FF805D',
    backgroundColor: '#6EE7B7',
  },
  {
    id: 'preset:blue_core',
    name: 'Cyan Hoodie Night-Owl',
    accentColor: '#38BDF8',
    backgroundColor: '#312E81',
  },
  {
    id: 'preset:lilac_ring',
    name: 'Lime Bunny Strategist',
    accentColor: '#C6F36B',
    backgroundColor: '#FCA5A5',
  },
];

const PRESET_ALIASES: Record<string, string> = {
  'preset:pink_blob_builder': 'preset:lime_orbit',
  'preset:blue_cap_coder': 'preset:coral_spark',
  'preset:mint_visor_hacker': 'preset:blue_prism',
  'preset:gold_shades_maker': 'preset:lilac_wave',
  'preset:lilac_antenna_bot': 'preset:lime_grid',
  'preset:coral_beanie_sprinter': 'preset:coral_peak',
  'preset:cyan_hoodie_night_owl': 'preset:blue_core',
  'preset:lime_bunny_strategist': 'preset:lilac_ring',
};

const PRESET_MAP = new Map<string, PresetAvatarMeta>(
  PRESET_AVATARS.map((p) => [p.id, p])
);

/**
 * Returns the preset avatar metadata by id or null if not a preset.
 */
export function getPresetAvatarMeta(avatarUrl?: string | null): PresetAvatarMeta | null {
  if (!avatarUrl || !avatarUrl.startsWith('preset:')) return null;
  const canonicalId = PRESET_ALIASES[avatarUrl] || avatarUrl;
  return PRESET_MAP.get(canonicalId) || null;
}

export function isPresetAvatarId(avatarUrl?: string | null): boolean {
  if (!avatarUrl || !avatarUrl.startsWith('preset:')) return false;
  const canonicalId = PRESET_ALIASES[avatarUrl] || avatarUrl;
  return Boolean(PRESET_MAP.has(canonicalId));
}

export function isAvatarImageUri(avatarUrl?: string | null): boolean {
  if (!avatarUrl) return false;
  return (
    avatarUrl.startsWith('http://') ||
    avatarUrl.startsWith('https://') ||
    avatarUrl.startsWith('file://') ||
    avatarUrl.startsWith('content://')
  );
}

export function resolveAvatarKind(
  avatarUrl?: string | null
): 'preset' | 'image' | 'monogram' {
  if (isPresetAvatarId(avatarUrl)) return 'preset';
  if (isAvatarImageUri(avatarUrl)) return 'image';
  return 'monogram';
}

/**
 * Client-side username validation:
 * - 3 to 20 characters
 * - lowercase letters, numbers, or underscores
 * - auto-strips leading '@' and whitespace
 */
export function validateUsername(rawUsername: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = rawUsername.trim().replace(/^@+/, '').toLowerCase();

  if (!normalized) {
    return { valid: false, normalized: '', error: 'Username is required.' };
  }

  if (normalized.length < 3) {
    return {
      valid: false,
      normalized,
      error: 'Username must be at least 3 characters.',
    };
  }

  if (normalized.length > 20) {
    return {
      valid: false,
      normalized,
      error: 'Username cannot exceed 20 characters.',
    };
  }

  const formatRegex = /^[a-z0-9_]{3,20}$/;
  if (!formatRegex.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Username can only contain lowercase letters, numbers, and underscores.',
    };
  }

  return { valid: true, normalized, error: null };
}

export interface UsernameCooldownStatus {
  canChange: boolean;
  nextChangeDate: string | null;
  daysRemaining: number;
}

/**
 * Calculates whether the user is currently eligible to update their username
 * according to the 30-day change cooldown.
 */
export function getUsernameCooldownStatus(
  changedAt?: string | null,
  nowDate: Date = new Date()
): UsernameCooldownStatus {
  if (!changedAt) {
    return { canChange: true, nextChangeDate: null, daysRemaining: 0 };
  }

  const lastChanged = new Date(changedAt);
  if (isNaN(lastChanged.getTime())) {
    return { canChange: true, nextChangeDate: null, daysRemaining: 0 };
  }

  const COOLDOWN_DAYS = 30;
  const cooldownMs = COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const unlockTime = lastChanged.getTime() + cooldownMs;
  const nowTime = nowDate.getTime();

  if (nowTime >= unlockTime) {
    return { canChange: true, nextChangeDate: null, daysRemaining: 0 };
  }

  const remainingMs = unlockTime - nowTime;
  const daysRemaining = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  const unlockDate = new Date(unlockTime);
  const formatter = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    canChange: false,
    nextChangeDate: formatter.format(unlockDate),
    daysRemaining,
  };
}

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const BASE64_LOOKUP = (() => {
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i++) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/**
 * Pure JS base64 decoder converting a base64 image string into a Uint8Array
 * so React Native / Hermes on Android never produces 0-byte uploads.
 */
export function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64
    .replace(/^data:[^;]+;base64,/, '')
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  if (!cleaned) return new Uint8Array(0);

  const padded =
    cleaned.length % 4 === 0
      ? cleaned
      : cleaned + '='.repeat(4 - (cleaned.length % 4));

  const effectivePadding = padded.endsWith('==')
    ? 2
    : padded.endsWith('=')
    ? 1
    : 0;
  const outputLength = Math.max(0, (padded.length / 4) * 3 - effectivePadding);
  const bytes = new Uint8Array(outputLength);

  let outIdx = 0;
  for (let i = 0; i < padded.length; i += 4) {
    const c1 = BASE64_LOOKUP[padded.charCodeAt(i)];
    const c2 = BASE64_LOOKUP[padded.charCodeAt(i + 1)];
    const c3 = padded.charAt(i + 2) === '=' ? 0 : BASE64_LOOKUP[padded.charCodeAt(i + 2)];
    const c4 = padded.charAt(i + 3) === '=' ? 0 : BASE64_LOOKUP[padded.charCodeAt(i + 3)];

    if (c1 < 0 || c2 < 0 || c3 < 0 || c4 < 0) {
      throw new Error('Avatar upload failed: Invalid base64 image data.');
    }

    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (outIdx < outputLength) bytes[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < outputLength) bytes[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < outputLength) bytes[outIdx++] = triple & 0xff;
  }

  return bytes;
}

/**
 * Uploads a local device image to the Supabase Storage 'avatars' bucket
 * from base64 (decoded to Uint8Array) or URI fallback, returning a cache-busted public URL.
 * Throws a clear error if upload fails so callers never overwrite avatar_url with null.
 */
export async function uploadUserAvatar(
  userId: string,
  options: { base64?: string | null; localUri?: string | null },
  clientOverride?: unknown
): Promise<string> {
  if (!userId) {
    throw new Error('Avatar upload failed: User is not authenticated.');
  }

  let bytes: Uint8Array;
  if (options.base64) {
    bytes = decodeBase64ToUint8Array(options.base64);
  } else if (options.localUri) {
    const response = await fetch(options.localUri);
    const arrayBuffer = await response.arrayBuffer();
    bytes = new Uint8Array(arrayBuffer);
  } else {
    throw new Error('Avatar upload failed: No image data selected.');
  }

  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Avatar upload failed: Image data is empty.');
  }

  // Storage client resolution
  let supabaseClient = clientOverride as any;
  if (!supabaseClient) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('./supabase');
    supabaseClient = mod.supabase;
  }

  const timestamp = Date.now();
  const filePath = `${userId}/avatar_${timestamp}.jpg`;

  const { error: uploadError } = await supabaseClient.storage
    .from('avatars')
    .upload(filePath, bytes, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (uploadError) {
    throw new Error(`Avatar upload failed: ${uploadError.message}`);
  }

  const { data: publicUrlData } = supabaseClient.storage
    .from('avatars')
    .getPublicUrl(filePath);

  const separator = publicUrlData.publicUrl.includes('?') ? '&' : '?';
  return `${publicUrlData.publicUrl}${separator}t=${timestamp}`;
}

export const AVATAR_CROP_VIEWPORT_SIZE = 280;
export const AVATAR_CROP_MIN_ZOOM = 1;
export const AVATAR_CROP_MAX_ZOOM = 4;

export interface AvatarCropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

function clampNumber(value: number, min: number, max: number): number {
  const clamped = Math.min(Math.max(value, min), max);
  return clamped === 0 ? 0 : clamped;
}

/**
 * Computes multi-touch pinch zoom scale clamped between minZoom and maxZoom.
 */
export function calculatePinchScale(
  initialScale: number,
  currentDist: number,
  initialDist: number,
  minZoom: number = AVATAR_CROP_MIN_ZOOM,
  maxZoom: number = AVATAR_CROP_MAX_ZOOM
): number {
  if (initialDist <= 0 || !Number.isFinite(currentDist) || !Number.isFinite(initialDist)) {
    return clampNumber(initialScale, minZoom, maxZoom);
  }
  const scaleRatio = currentDist / initialDist;
  return clampNumber(initialScale * scaleRatio, minZoom, maxZoom);
}

/**
 * Computes the base scale factor so an image covers the square crop viewport with no empty gaps.
 */
export function computeAvatarCoverScale(
  imageWidth: number,
  imageHeight: number,
  viewportSize: number = AVATAR_CROP_VIEWPORT_SIZE
): number {
  if (imageWidth <= 0 || imageHeight <= 0 || viewportSize <= 0) {
    return 1;
  }
  return Math.max(viewportSize / imageWidth, viewportSize / imageHeight);
}

/**
 * Clamps pan offsets so the scaled image edges never pull inside the square crop viewport.
 */
export function clampAvatarCropOffset(params: {
  imageWidth: number;
  imageHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  viewportSize?: number;
}): { offsetX: number; offsetY: number; maxOffsetX: number; maxOffsetY: number } {
  const viewportSize = params.viewportSize ?? AVATAR_CROP_VIEWPORT_SIZE;
  const zoom = clampNumber(params.zoom, AVATAR_CROP_MIN_ZOOM, AVATAR_CROP_MAX_ZOOM);
  const baseScale = computeAvatarCoverScale(params.imageWidth, params.imageHeight, viewportSize);
  const effectiveScale = baseScale * zoom;

  const displayW = params.imageWidth * effectiveScale;
  const displayH = params.imageHeight * effectiveScale;

  const maxOffsetX = Math.max(0, (displayW - viewportSize) / 2);
  const maxOffsetY = Math.max(0, (displayH - viewportSize) / 2);

  return {
    offsetX: clampNumber(params.offsetX, -maxOffsetX, maxOffsetX),
    offsetY: clampNumber(params.offsetY, -maxOffsetY, maxOffsetY),
    maxOffsetX,
    maxOffsetY,
  };
}

/**
 * Maps the visible square viewport offset and zoom back into clamped original image pixel coordinates.
 */
export function computeAvatarCropRect(params: {
  imageWidth: number;
  imageHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  viewportSize?: number;
}): AvatarCropRect {
  const viewportSize = params.viewportSize ?? AVATAR_CROP_VIEWPORT_SIZE;
  const safeW = Math.max(1, Math.round(params.imageWidth));
  const safeH = Math.max(1, Math.round(params.imageHeight));
  const zoom = clampNumber(params.zoom, AVATAR_CROP_MIN_ZOOM, AVATAR_CROP_MAX_ZOOM);
  const baseScale = computeAvatarCoverScale(safeW, safeH, viewportSize);
  const effectiveScale = baseScale * zoom;

  const displayW = safeW * effectiveScale;
  const displayH = safeH * effectiveScale;

  const { offsetX, offsetY } = clampAvatarCropOffset({
    imageWidth: safeW,
    imageHeight: safeH,
    zoom,
    offsetX: params.offsetX,
    offsetY: params.offsetY,
    viewportSize,
  });

  const cropLeftDisplay = displayW / 2 - viewportSize / 2 - offsetX;
  const cropTopDisplay = displayH / 2 - viewportSize / 2 - offsetY;

  const cropSize = Math.max(
    1,
    Math.min(safeW, safeH, Math.round(viewportSize / effectiveScale))
  );
  const originX = clampNumber(
    Math.round(cropLeftDisplay / effectiveScale),
    0,
    Math.max(0, safeW - cropSize)
  );
  const originY = clampNumber(
    Math.round(cropTopDisplay / effectiveScale),
    0,
    Math.max(0, safeH - cropSize)
  );

  return {
    originX,
    originY,
    width: cropSize,
    height: cropSize,
  };
}

export const USERNAME_DEBOUNCE_MS = 350;

export type UsernameCheckStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'taken'
  | 'invalid'
  | 'error';

export interface UsernameCheckState {
  status: UsernameCheckStatus;
  normalized: string;
  message: string | null;
  isAvailable: boolean;
}

/**
 * Normalizes raw username input as the user types:
 * - strips leading whitespace and '@' characters
 * - lowercases characters
 */
export function normalizeUsernameInput(raw: string): string {
  return raw.replace(/^[\s@]+/, '').toLowerCase();
}

/**
 * Evaluates a username synchronously before scheduling a remote RPC check.
 * Returns a resolved UsernameCheckState when no RPC check is needed (idle, current, or invalid),
 * or null when a debounced check_username_available RPC should be dispatched.
 */
export function evaluateUsernameBeforeCheck(
  rawUsername: string,
  currentUsername?: string | null
): UsernameCheckState | null {
  const normalized = rawUsername.trim().replace(/^@+/, '').toLowerCase();

  if (!normalized) {
    return {
      status: 'idle',
      normalized: '',
      message: null,
      isAvailable: false,
    };
  }

  const normalizedCurrent = currentUsername
    ? currentUsername.trim().replace(/^@+/, '').toLowerCase()
    : '';

  if (normalizedCurrent && normalized === normalizedCurrent) {
    return {
      status: 'idle',
      normalized,
      message: 'Your current username',
      isAvailable: true,
    };
  }

  const validation = validateUsername(normalized);
  if (!validation.valid) {
    return {
      status: 'invalid',
      normalized,
      message: validation.error,
      isAvailable: false,
    };
  }

  return null;
}

export interface RpcClientLike {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}

/**
 * Calls public.check_username_available(p_username) via Supabase RPC.
 */
export async function checkUsernameAvailableRpc(
  username: string,
  clientOverride?: RpcClientLike
): Promise<{ available: boolean; error: string | null }> {
  const normalized = username.trim().replace(/^@+/, '').toLowerCase();
  const validation = validateUsername(normalized);
  if (!validation.valid) {
    return { available: false, error: null };
  }

  try {
    let client = clientOverride;
    if (!client) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('./supabase');
      client = mod.supabase as RpcClientLike;
    }

    const { data, error } = await client.rpc('check_username_available', {
      p_username: normalized,
    });

    if (error) {
      return {
        available: false,
        error: error.message || 'Unable to check username availability.',
      };
    }

    return { available: Boolean(data), error: null };
  } catch (err: unknown) {
    return {
      available: false,
      error: err instanceof Error ? err.message : 'Unable to check username availability.',
    };
  }
}

export interface DebouncedCheckerOptions {
  debounceMs?: number;
  currentUsername?: string | null;
  checkFn?: (
    username: string
  ) => Promise<{ available: boolean; error: string | null }>;
  onStateChange: (state: UsernameCheckState) => void;
}

/**
 * Creates a debounced username availability checker that cancels stale timers
 * and ignores out-of-order RPC responses.
 */
export function createDebouncedUsernameChecker(options: DebouncedCheckerOptions) {
  const debounceMs = options.debounceMs ?? USERNAME_DEBOUNCE_MS;
  const checkFn = options.checkFn ?? ((u: string) => checkUsernameAvailableRpc(u));
  let currentUsername = options.currentUsername ?? null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let requestSeq = 0;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    requestSeq += 1;
  };

  const setCurrentUsername = (username?: string | null) => {
    currentUsername = username ?? null;
  };

  const check = (rawUsername: string) => {
    cancel();

    const syncResult = evaluateUsernameBeforeCheck(rawUsername, currentUsername);
    if (syncResult) {
      options.onStateChange(syncResult);
      return;
    }

    const normalized = rawUsername.trim().replace(/^@+/, '').toLowerCase();
    const seq = requestSeq;

    options.onStateChange({
      status: 'checking',
      normalized,
      message: 'Checking availability...',
      isAvailable: false,
    });

    timer = setTimeout(async () => {
      timer = null;
      const result = await checkFn(normalized);
      if (seq !== requestSeq) {
        return;
      }

      if (result.error) {
        options.onStateChange({
          status: 'error',
          normalized,
          message: 'Unable to check availability right now.',
          isAvailable: false,
        });
        return;
      }

      if (result.available) {
        options.onStateChange({
          status: 'available',
          normalized,
          message: `@${normalized} is available`,
          isAvailable: true,
        });
      } else {
        options.onStateChange({
          status: 'taken',
          normalized,
          message: 'This username is already taken',
          isAvailable: false,
        });
      }
    }, debounceMs);
  };

  return {
    check,
    cancel,
    setCurrentUsername,
  };
}
