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
  expect(hit.length / 48000 / .94).toBeLessThan(.125);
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

it('keeps the full take playing and accents only the completed fold', async () => {
  vi.useFakeTimers();
  const start = vi.fn(), serve = vi.fn();
  const data = new ArrayBuffer(291104);
  new DataView(data).setUint32(0, 0x52494646);
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: () => data }));
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    createBuffer = () => ({getChannelData: () => new Float32Array(145530)});
    createBufferSource = () => ({start, stop: vi.fn(), connect: vi.fn(), playbackRate:{value:1}});
    close = vi.fn().mockResolvedValue(undefined);
  });
  try {
    const sound = new SliceSound();
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 17; i++) {
      sound.play();
      sound.wrap(serve);
      vi.advanceTimersByTime(150);
    }
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(0,0,2.93);
    expect(serve).toHaveBeenCalledTimes(1);
    sound.finish();
    sound.finish();
    vi.advanceTimersByTime(800);
    expect(start).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenLastCalledWith(0,2.93);
    sound.play();
    sound.wrap(serve);
    sound.toggle();
    vi.advanceTimersByTime(1000);
    expect(serve).toHaveBeenCalledTimes(1);
    sound.dispose();
  } finally {
    localStorage.removeItem('kb.cut.sound');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
