import { Orders } from './orders';

describe('Daily orders', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026,11,17,12));
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('kb.orders.v1.991');
  });

  it('counts cuts, preserves the correct prefix on misses and awards a weekday sticker', () => {
    const game = new Orders();
    game.start(991);
    for (const target of [12,18,24]) {
      game.add(game.recipe()[0]!);
      expect(game.step()).toBe(0);
      for (let i=0;i<target;i++) game.cut(991);
      expect(game.ready()).toBe(true);
      const [first,...rest] = game.recipe();
      game.add(first!);
      game.add(first!);
      expect(game.missed()).toBe(true);
      expect(game.step()).toBe(1);
      rest.forEach(index=>game.add(index));
    }
    expect(game.has(4)).toBe(true);
    const other = new Orders();
    other.start(991);
    expect(other.served()).toBe(3);
    other.start(992);
    expect(other.collection()).toBe(0);
    vi.advanceTimersByTime(86400000);
    game.cut(991);
    expect(game.served()).toBe(0);
    expect(game.has(4)).toBe(true);
    expect(game.day()).toBe(5);
  });
});
