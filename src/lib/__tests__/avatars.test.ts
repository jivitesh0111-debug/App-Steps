/**
 * src/lib/__tests__/avatars.test.ts
 * Unit tests for User Identity & Avatar System:
 * - validateUsername rules (length, characters, normalization)
 * - getUsernameCooldownStatus (30-day cooldown logic and formatted date)
 * - Preset avatar resolution & geometric integrity (8 presets, zero emojis)
 * - UserAvatar component specification (exports, 8 geometric SVGs, zero emojis)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  PRESET_AVATARS,
  getPresetAvatarMeta,
  isPresetAvatarId,
  isAvatarImageUri,
  resolveAvatarKind,
  decodeBase64ToUint8Array,
  uploadUserAvatar,
  AVATAR_CROP_VIEWPORT_SIZE,
  AVATAR_CROP_MIN_ZOOM,
  AVATAR_CROP_MAX_ZOOM,
  computeAvatarCoverScale,
  clampAvatarCropOffset,
  computeAvatarCropRect,
  validateUsername,
  getUsernameCooldownStatus,
} from '../avatars.ts';

describe('User Identity - validateUsername', () => {
  it('accepts valid usernames of 3 to 20 characters with letters, numbers, and underscores', () => {
    const validNames = ['volt', 'dev_01', 'builder_2026', 'code_ninja', 'abc', '123_456'];
    for (const name of validNames) {
      const res = validateUsername(name);
      assert.strictEqual(res.valid, true, `Expected "${name}" to be valid`);
      assert.strictEqual(res.error, null);
    }
  });

  it('normalizes leading @ symbols, trailing whitespace, and converts to lowercase', () => {
    const res = validateUsername('  @Volt_Dev  ');
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.normalized, 'volt_dev');
    assert.strictEqual(res.error, null);
  });

  it('rejects empty, whitespace-only, or @-only input', () => {
    assert.strictEqual(validateUsername('').valid, false);
    assert.strictEqual(validateUsername('   ').valid, false);
    assert.strictEqual(validateUsername('@@@').valid, false);
    assert.strictEqual(validateUsername('').error, 'Username is required.');
  });

  it('rejects usernames shorter than 3 characters', () => {
    const res = validateUsername('ab');
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.error, 'Username must be at least 3 characters.');
  });

  it('rejects usernames longer than 20 characters', () => {
    const longName = 'this_is_a_very_long_username_over_limit';
    const res = validateUsername(longName);
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.error, 'Username cannot exceed 20 characters.');
  });

  it('rejects special characters, hyphens, and spaces inside username', () => {
    const invalidNames = ['user-name', 'dev.ops', 'john doe', 'volt!', 'alex$'];
    for (const name of invalidNames) {
      const res = validateUsername(name);
      assert.strictEqual(res.valid, false, `Expected "${name}" to be rejected`);
      assert.strictEqual(
        res.error,
        'Username can only contain lowercase letters, numbers, and underscores.'
      );
    }
  });
});

describe('User Identity - getUsernameCooldownStatus', () => {
  it('allows immediate change if changedAt is null, undefined, or empty', () => {
    const resNull = getUsernameCooldownStatus(null);
    assert.strictEqual(resNull.canChange, true);
    assert.strictEqual(resNull.nextChangeDate, null);
    assert.strictEqual(resNull.daysRemaining, 0);

    const resUndef = getUsernameCooldownStatus(undefined);
    assert.strictEqual(resUndef.canChange, true);
  });

  it('enforces 30-day cooldown when changed recently', () => {
    const fakeNow = new Date('2026-11-24T12:00:00Z');
    // Changed 5 days ago (Nov 19)
    const recentDate = new Date('2026-11-19T12:00:00Z').toISOString();

    const res = getUsernameCooldownStatus(recentDate, fakeNow);
    assert.strictEqual(res.canChange, false);
    assert.strictEqual(res.daysRemaining, 25);
    assert.ok(res.nextChangeDate !== null);
    // 30 days after Nov 19 is Dec 19
    assert.ok(res.nextChangeDate.includes('Dec 19, 2026'));
  });

  it('allows change when 30 days have elapsed', () => {
    const fakeNow = new Date('2026-11-24T12:00:00Z');
    // Changed 31 days ago (Oct 24)
    const pastDate = new Date('2026-10-24T12:00:00Z').toISOString();

    const res = getUsernameCooldownStatus(pastDate, fakeNow);
    assert.strictEqual(res.canChange, true);
    assert.strictEqual(res.daysRemaining, 0);
    assert.strictEqual(res.nextChangeDate, null);
  });

  it('handles exact 30-day boundary gracefully', () => {
    const fakeNow = new Date('2026-11-24T12:00:00Z');
    // Exactly 30 days earlier
    const exactDate = new Date('2026-10-25T12:00:00Z').toISOString();

    const res = getUsernameCooldownStatus(exactDate, fakeNow);
    assert.strictEqual(res.canChange, true);
  });
});

describe('User Identity - Built-in Geometric Presets & Zero Emojis', () => {
  it('provides exactly 8 geometric preset avatars', () => {
    assert.strictEqual(PRESET_AVATARS.length, 8);
  });

  it('ensures all 8 preset IDs start with "preset:" and map correctly', () => {
    const expectedIds = [
      'preset:lime_orbit',
      'preset:coral_spark',
      'preset:blue_prism',
      'preset:lilac_wave',
      'preset:lime_grid',
      'preset:coral_peak',
      'preset:blue_core',
      'preset:lilac_ring',
    ];

    for (const id of expectedIds) {
      assert.strictEqual(isPresetAvatarId(id), true, `Expected "${id}" to be a valid preset`);
      const meta = getPresetAvatarMeta(id);
      assert.ok(meta !== null, `Expected preset for "${id}" to resolve`);
      assert.strictEqual(meta?.id, id);
      assert.ok(meta?.accentColor.startsWith('#'));
      assert.ok(meta?.backgroundColor.startsWith('#'));
    }
  });

  it('returns null for non-preset avatar URLs', () => {
    assert.strictEqual(getPresetAvatarMeta(null), null);
    assert.strictEqual(getPresetAvatarMeta('https://supabase.co/avatar.jpg'), null);
    assert.strictEqual(getPresetAvatarMeta('file:///local/photo.jpg'), null);
    assert.strictEqual(isPresetAvatarId('https://supabase.co/avatar.jpg'), false);
  });

  it('has zero emojis across avatars.ts source code and preset names', () => {
    const emojiRegex = /[\u{1F300}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}\u{26A1}\u{1F525}\u{1F3C6}\u{2728}]/u;
    const avatarsFilePath = path.resolve(process.cwd(), 'src/lib/avatars.ts');
    const content = fs.readFileSync(avatarsFilePath, 'utf8');
    assert.strictEqual(emojiRegex.test(content), false, 'Found emoji in avatars.ts');

    for (const preset of PRESET_AVATARS) {
      assert.strictEqual(emojiRegex.test(preset.name), false, `Found emoji in preset name "${preset.name}"`);
    }
  });

  it('verifies UserAvatar component specification and zero emojis', () => {
    const userAvatarPath = path.resolve(process.cwd(), 'src/components/ui/UserAvatar.tsx');
    const source = fs.readFileSync(userAvatarPath, 'utf8');
    const emojiRegex = /[\u{1F300}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}\u{26A1}\u{1F525}\u{1F3C6}\u{2728}]/u;

    assert.ok(source.includes('export function UserAvatar'));
    assert.ok(source.includes('export function PresetAvatarSvg'));
    // New character illustration exports
    assert.ok(source.includes('export function PinkBlobBuilderSvg'));
    assert.ok(source.includes('export function BlueCapCoderSvg'));
    assert.ok(source.includes('export function MintVisorHackerSvg'));
    assert.ok(source.includes('export function GoldShadesMakerSvg'));
    assert.ok(source.includes('export function LilacAntennaBotSvg'));
    assert.ok(source.includes('export function CoralBeanieSprinterSvg'));
    assert.ok(source.includes('export function CyanHoodieNightOwlSvg'));
    assert.ok(source.includes('export function LimeBunnyStrategistSvg'));
    // Backward-compatible named exports
    assert.ok(source.includes('export function LimeOrbitSvg'));
    assert.ok(source.includes('export function CoralSparkSvg'));
    assert.ok(source.includes('export function BluePrismSvg'));
    assert.ok(source.includes('export function LilacWaveSvg'));
    assert.ok(source.includes('export function LimeGridSvg'));
    assert.ok(source.includes('export function CoralPeakSvg'));
    assert.ok(source.includes('export function BlueCoreSvg'));
    assert.ok(source.includes('export function LilacRingSvg'));
    assert.ok(source.includes('viewBox="0 0 64 64"'));
    assert.ok(source.includes('resizeMode="cover"'));
    assert.ok(source.includes('isAvatarImageUri'));
    assert.ok(source.includes('failedUrl === avatarUrl'));
    assert.strictEqual(emojiRegex.test(source), false, 'Found emoji in UserAvatar.tsx');
  });
});

describe('User Identity - Base64 Decoding, Upload & Avatar Resolution', () => {
  it('decodes base64 strings (with padding, whitespace, and data URI prefix) into exact Uint8Array bytes', () => {
    assert.deepStrictEqual(Array.from(decodeBase64ToUint8Array('AQID')), [1, 2, 3]);
    assert.deepStrictEqual(Array.from(decodeBase64ToUint8Array('AQI=')), [1, 2]);
    assert.deepStrictEqual(Array.from(decodeBase64ToUint8Array('AQ==')), [1]);

    const helloBytes = decodeBase64ToUint8Array('data:image/jpeg;base64, SGVs\nbG8=');
    assert.strictEqual(Buffer.from(helloBytes).toString('utf8'), 'Hello');
    assert.strictEqual(decodeBase64ToUint8Array('').byteLength, 0);
  });

  it('throws on invalid base64 input', () => {
    assert.throws(() => decodeBase64ToUint8Array('!@#$'), /Invalid base64 image data/);
  });

  it('uploads decoded Uint8Array bytes and returns a cache-busted publicUrl', async () => {
    let uploadedPath = '';
    let uploadedBytes: Uint8Array | null = null;
    let uploadedOptions: Record<string, unknown> | undefined;

    const mockClient = {
      storage: {
        from: (bucket: string) => {
          assert.strictEqual(bucket, 'avatars');
          return {
            upload: async (
              filePath: string,
              body: Uint8Array,
              opts: Record<string, unknown>
            ) => {
              uploadedPath = filePath;
              uploadedBytes = body;
              uploadedOptions = opts;
              return { error: null };
            },
            getPublicUrl: (filePath: string) => ({
              data: {
                publicUrl: `https://example.supabase.co/storage/v1/object/public/avatars/${filePath}`,
              },
            }),
          };
        },
      },
    };

    const publicUrl = await uploadUserAvatar(
      'user-123',
      { base64: 'AQIDBA==', localUri: 'file:///tmp/avatar.jpg' },
      mockClient
    );

    assert.match(uploadedPath, /^user-123\/avatar_\d+\.jpg$/);
    assert.ok(uploadedBytes instanceof Uint8Array);
    assert.deepStrictEqual(Array.from(uploadedBytes!), [1, 2, 3, 4]);
    assert.deepStrictEqual(uploadedOptions, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    assert.match(
      publicUrl,
      /^https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/avatars\/user-123\/avatar_\d+\.jpg\?t=\d+$/
    );
  });

  it('throws a clear error when storage upload fails instead of returning null', async () => {
    const failingClient = {
      storage: {
        from: () => ({
          upload: async () => ({ error: { message: 'new row violates row-level security policy' } }),
          getPublicUrl: () => ({ data: { publicUrl: '' } }),
        }),
      },
    };

    await assert.rejects(
      () =>
        uploadUserAvatar(
          'user-123',
          { base64: 'AQID', localUri: 'file:///tmp/avatar.jpg' },
          failingClient
        ),
      /Avatar upload failed: new row violates row-level security policy/
    );
  });

  it('resolves preset:, remote/local image URIs, and monogram fallbacks accurately', () => {
    assert.strictEqual(resolveAvatarKind('preset:lime_orbit'), 'preset');
    assert.strictEqual(resolveAvatarKind('https://cdn.example.com/a.jpg?t=1'), 'image');
    assert.strictEqual(resolveAvatarKind('http://localhost/a.jpg'), 'image');
    assert.strictEqual(resolveAvatarKind('file:///data/user/0/avatar.jpg'), 'image');
    assert.strictEqual(resolveAvatarKind('content://media/external/images/1'), 'image');
    assert.strictEqual(resolveAvatarKind(null), 'monogram');
    assert.strictEqual(resolveAvatarKind(undefined), 'monogram');
    assert.strictEqual(resolveAvatarKind(''), 'monogram');
    assert.strictEqual(isAvatarImageUri('preset:lime_orbit'), false);
    assert.strictEqual(isAvatarImageUri('https://cdn.example.com/a.jpg'), true);
  });
});

describe('User Identity - Avatar Crop Viewport Coordinate Math', () => {
  it('computes cover scale so portrait and landscape images fill 280x280 without gaps', () => {
    assert.strictEqual(AVATAR_CROP_VIEWPORT_SIZE, 280);
    assert.strictEqual(AVATAR_CROP_MIN_ZOOM, 1);
    assert.strictEqual(AVATAR_CROP_MAX_ZOOM, 4);

    // 1000x500 landscape -> scale by height (280/500 = 0.56)
    assert.ok(Math.abs(computeAvatarCoverScale(1000, 500) - 0.56) < 1e-6);
    // 600x1200 portrait -> scale by width (280/600)
    assert.ok(Math.abs(computeAvatarCoverScale(600, 1200) - 280 / 600) < 1e-6);
  });

  it('clamps pan offsets so image edges never pull inside the 280x280 crop viewport', () => {
    // 1000x500 at 1.0x -> display 560x280 -> maxOffsetX = 140, maxOffsetY = 0
    const clampedAt1x = clampAvatarCropOffset({
      imageWidth: 1000,
      imageHeight: 500,
      zoom: 1,
      offsetX: 999,
      offsetY: -200,
    });
    assert.strictEqual(clampedAt1x.maxOffsetX, 140);
    assert.strictEqual(clampedAt1x.maxOffsetY, 0);
    assert.strictEqual(clampedAt1x.offsetX, 140);
    assert.strictEqual(clampedAt1x.offsetY, 0);

    // 1000x500 at 2.0x -> display 1120x560 -> maxOffsetX = 420, maxOffsetY = 140
    const clampedAt2x = clampAvatarCropOffset({
      imageWidth: 1000,
      imageHeight: 500,
      zoom: 2,
      offsetX: -600,
      offsetY: 300,
    });
    assert.strictEqual(clampedAt2x.offsetX, -420);
    assert.strictEqual(clampedAt2x.offsetY, 140);
  });

  it('maps pan and zoom into valid clamped pixel crop rectangles', () => {
    // Centered 1000x500 at 1.0x -> 500x500 centered square at originX=250, originY=0
    assert.deepStrictEqual(
      computeAvatarCropRect({
        imageWidth: 1000,
        imageHeight: 500,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
      }),
      { originX: 250, originY: 0, width: 500, height: 500 }
    );

    // Pan far right (+500, clamped to +140) -> left edge originX=0
    assert.deepStrictEqual(
      computeAvatarCropRect({
        imageWidth: 1000,
        imageHeight: 500,
        zoom: 1,
        offsetX: 500,
        offsetY: 0,
      }),
      { originX: 0, originY: 0, width: 500, height: 500 }
    );

    // Pan far left (-500, clamped to -140) -> right edge originX=500
    assert.deepStrictEqual(
      computeAvatarCropRect({
        imageWidth: 1000,
        imageHeight: 500,
        zoom: 1,
        offsetX: -500,
        offsetY: 0,
      }),
      { originX: 500, originY: 0, width: 500, height: 500 }
    );

    // 2.0x zoom on 1000x500 with extreme bottom-right pan -> 250x250 square at (750, 250)
    const zoomedBottomRight = computeAvatarCropRect({
      imageWidth: 1000,
      imageHeight: 500,
      zoom: 2,
      offsetX: -1000,
      offsetY: -1000,
    });
    assert.deepStrictEqual(zoomedBottomRight, {
      originX: 750,
      originY: 250,
      width: 250,
      height: 250,
    });

    // Portrait 800x1600 at 3.0x zoom -> crop bounds never exceed image dimensions
    const portraitRect = computeAvatarCropRect({
      imageWidth: 800,
      imageHeight: 1600,
      zoom: 4, // over max 3.0x -> clamped to 3.0x
      offsetX: -9999,
      offsetY: -9999,
    });
    assert.ok(portraitRect.originX >= 0);
    assert.ok(portraitRect.originY >= 0);
    assert.ok(portraitRect.originX + portraitRect.width <= 800);
    assert.ok(portraitRect.originY + portraitRect.height <= 1600);
    assert.strictEqual(portraitRect.width, portraitRect.height);
  });

  it('verifies AvatarCropModal specification and zero emojis', () => {
    const modalPath = path.resolve(process.cwd(), 'src/components/ui/AvatarCropModal.tsx');
    const source = fs.readFileSync(modalPath, 'utf8');
    const emojiRegex = /\p{Extended_Pictographic}/u;

    assert.ok(source.includes('export function AvatarCropModal'));
    assert.ok(source.includes('Adjust Photo'));
    assert.ok(source.includes('manipulateAsync'));
    assert.ok(source.includes('#C6F36B'));
    assert.ok(source.includes('width: 512, height: 512'));
    assert.strictEqual(emojiRegex.test(source), false, 'Found emoji in AvatarCropModal.tsx');
  });
});
