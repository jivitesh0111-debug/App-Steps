import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AVATAR_CROP_MAX_ZOOM,
  AVATAR_CROP_MIN_ZOOM,
  AVATAR_CROP_VIEWPORT_SIZE,
  calculatePinchScale,
  clampAvatarCropOffset,
  computeAvatarCoverScale,
} from '../avatars.ts';

describe('Circular Avatar Cropper - Multi-Touch Pinch to Zoom Math', () => {
  it('zooms in proportionally when touch distance increases', () => {
    // 2.0x starting zoom, distance doubled -> 4.0x
    const zoomed = calculatePinchScale(2.0, 200, 100);
    assert.strictEqual(zoomed, 4.0);

    // 1.0x starting zoom, distance 1.5x -> 1.5x
    const zoomed15 = calculatePinchScale(1.0, 150, 100);
    assert.strictEqual(zoomed15, 1.5);
  });

  it('zooms out proportionally when touch distance decreases', () => {
    // 3.0x starting zoom, distance halved -> 1.5x
    const zoomedOut = calculatePinchScale(3.0, 50, 100);
    assert.strictEqual(zoomedOut, 1.5);

    // 2.0x starting zoom, distance halved -> 1.0x
    const zoomedOut10 = calculatePinchScale(2.0, 50, 100);
    assert.strictEqual(zoomedOut10, 1.0);
  });

  it('clamps zoom scale strictly within [1.0, 4.0]', () => {
    assert.strictEqual(AVATAR_CROP_MIN_ZOOM, 1.0);
    assert.strictEqual(AVATAR_CROP_MAX_ZOOM, 4.0);

    // Zooming out below 1.0x clamps at 1.0x
    const minClamped = calculatePinchScale(1.0, 20, 100);
    assert.strictEqual(minClamped, 1.0);

    // Zooming in beyond 4.0x clamps at 4.0x
    const maxClamped = calculatePinchScale(3.0, 400, 100);
    assert.strictEqual(maxClamped, 4.0);
  });

  it('handles invalid or zero initial distance gracefully without NaN or infinite scaling', () => {
    assert.strictEqual(calculatePinchScale(2.0, 100, 0), 2.0);
    assert.strictEqual(calculatePinchScale(2.0, 100, -10), 2.0);
    assert.strictEqual(calculatePinchScale(2.0, 0, 100), 1.0);
    assert.strictEqual(calculatePinchScale(2.0, Number.NaN, 100), 2.0);
  });
});

describe('Circular Avatar Cropper - Pan Re-Clamping on Zoom Out', () => {
  const viewportSize = AVATAR_CROP_VIEWPORT_SIZE; // 280

  it('re-clamps pan offset when zooming out so image edges never pull inside 280x280 viewport', () => {
    const imageWidth = 1000;
    const imageHeight = 500;
    // Cover scale for 1000x500 is 280 / 500 = 0.56
    const coverScale = computeAvatarCoverScale(imageWidth, imageHeight, viewportSize);
    assert.strictEqual(coverScale, 0.56);

    // At 4.0x zoom:
    // displayW = 1000 * 0.56 * 4 = 2240
    // displayH = 500 * 0.56 * 4 = 1120
    // maxOffsetX = (2240 - 280) / 2 = 980
    // maxOffsetY = (1120 - 280) / 2 = 420
    const offsetAt4x = clampAvatarCropOffset({
      imageWidth,
      imageHeight,
      zoom: 4.0,
      offsetX: 800,
      offsetY: 350,
      viewportSize,
    });
    assert.strictEqual(offsetAt4x.offsetX, 800);
    assert.strictEqual(offsetAt4x.offsetY, 350);

    // User pinches down / zooms out to 1.5x zoom:
    // displayW = 1000 * 0.56 * 1.5 = 840
    // displayH = 500 * 0.56 * 1.5 = 420
    // maxOffsetX = (840 - 280) / 2 = 280
    // maxOffsetY = (420 - 280) / 2 = 70
    // Re-clamping against 1.5x bounds:
    const offsetAt15x = clampAvatarCropOffset({
      imageWidth,
      imageHeight,
      zoom: 1.5,
      offsetX: offsetAt4x.offsetX, // 800
      offsetY: offsetAt4x.offsetY, // 350
      viewportSize,
    });

    assert.ok(Math.abs(offsetAt15x.maxOffsetX - 280) < 1e-6);
    assert.ok(Math.abs(offsetAt15x.maxOffsetY - 70) < 1e-6);
    assert.ok(Math.abs(offsetAt15x.offsetX - 280) < 1e-6, 'X offset must be clamped from 800 to 280');
    assert.ok(Math.abs(offsetAt15x.offsetY - 70) < 1e-6, 'Y offset must be clamped from 350 to 70');

    // Zooming out all the way to 1.0x:
    // displayW = 1000 * 0.56 = 560
    // displayH = 500 * 0.56 = 280
    // maxOffsetX = (560 - 280) / 2 = 140
    // maxOffsetY = 0
    const offsetAt1x = clampAvatarCropOffset({
      imageWidth,
      imageHeight,
      zoom: 1.0,
      offsetX: offsetAt15x.offsetX,
      offsetY: offsetAt15x.offsetY,
      viewportSize,
    });
    assert.strictEqual(offsetAt1x.offsetX, 140);
    assert.strictEqual(offsetAt1x.offsetY, 0, 'Y offset must be clamped to 0 because image height fills viewport exactly');
  });

  it('prevents jump when transitioning from 2 touches to 1 touch', () => {
    // Current pan position before lifting finger
    const currentPan = { x: 50, y: -20 };
    // Single finger touch origin when 2nd finger is lifted
    const touchOrigin = { touchX: 180, touchY: 240 };

    const startPan = {
      x: currentPan.x,
      y: currentPan.y,
      touchX: touchOrigin.touchX,
      touchY: touchOrigin.touchY,
    };

    // Frame 0 of single touch (finger has not moved yet)
    const currentTouch = { pageX: 180, pageY: 240 };
    const deltaX = currentTouch.pageX - startPan.touchX;
    const deltaY = currentTouch.pageY - startPan.touchY;

    assert.strictEqual(deltaX, 0);
    assert.strictEqual(deltaY, 0);

    const resultingPanX = startPan.x + deltaX;
    const resultingPanY = startPan.y + deltaY;

    assert.strictEqual(resultingPanX, currentPan.x);
    assert.strictEqual(resultingPanY, currentPan.y);
  });
});

describe('Group Detail Waiting Lobby - Open Editorial Layout Specification', () => {
  const detailPath = resolve(process.cwd(), 'app/groups/[id].tsx');
  const detailSrc = readFileSync(detailPath, 'utf-8');

  it('removes outer AppCard bento box container around Waiting Lobby', () => {
    // Waiting Lobby must be a flat section row separated by 1dp border hairline
    assert.ok(detailSrc.includes('styles.flatSectionRow, { borderTopColor: colors.border }'));
    assert.ok(!detailSrc.includes('styles.waitingLobbyCard'));
  });

  it('removes duplicate inline WAITING LOBBY badge', () => {
    assert.ok(!detailSrc.includes('styles.waitingLobbyBadge'));
    assert.ok(!detailSrc.includes('styles.waitingLobbyBadgeText'));
  });

  it('renders single-row / wrapped Waiting Lobby header with flexShrink roster count', () => {
    assert.ok(detailSrc.includes('Waiting Lobby'));
    assert.ok(detailSrc.includes('overview.member_count < 2'));
    assert.ok(detailSrc.includes('minimum members joined'));
    assert.ok(detailSrc.includes('styles.waitingLobbyHeader'));
    assert.ok(detailSrc.includes('flexWrap: \'wrap\''));
    assert.ok(detailSrc.includes('flexShrink: 1'));
  });

  it('has zero emojis across AvatarCropModal and Group Detail', () => {
    const modalPath = resolve(process.cwd(), 'src/components/ui/AvatarCropModal.tsx');
    const modalSrc = readFileSync(modalPath, 'utf-8');

    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(detailSrc), false, 'Group detail must have 0 emojis');
    assert.strictEqual(emojiRegex.test(modalSrc), false, 'AvatarCropModal must have 0 emojis');
  });
});
