import { SliceSound, spitScene, woodHit } from './spit-effects';

it('unlocks each scene at its threshold and keeps the cosmos after level 1000', () => {
  [1, 10, 50, 100, 200, 250, 500, 1000].forEach((level, tier) => {
    expect(spitScene(level).tier).toBe(tier);
    if (tier) expect(spitScene(level - 1).next).toBe(level);
  });
  expect(spitScene(459).next).toBe(500);
  expect(spitScene(999).next).toBe(1000);
  expect(spitScene(1001).next).toBeUndefined();
});

it('ends a wood impact before the next accepted tap', () => {
  const hit = woodHit(48000);
  expect(hit.length / 48000 / .94).toBeLessThan(.145);
  expect(Math.max(...hit.map(Math.abs))).toBeLessThan(1);
  expect(Math.max(...hit)).toBeGreaterThan(.2);
  expect(Math.abs(hit.at(-1)!)).toBeLessThan(.001);
});

it('plays one source per hit, persists mute and releases audio', () => {
  const start = vi.fn(), close = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    sampleRate = 44100;
    close = close;
    createBuffer = () => ({ getChannelData: () => new Float32Array(6000) });
    createBufferSource = () => ({ playbackRate: {value:1}, connect:vi.fn(), start });
  });
  try {
    const sound = new SliceSound();
    sound.play();
    expect(start).toHaveBeenCalledTimes(1);
    sound.toggle();
    new SliceSound().play();
    expect(start).toHaveBeenCalledTimes(1);
    sound.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    localStorage.removeItem('kb.cut.sound');
    vi.unstubAllGlobals();
  }
});
