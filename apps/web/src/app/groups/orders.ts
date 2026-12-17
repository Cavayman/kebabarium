import { computed, signal } from '@angular/core';

const ingredients = ['🍅','🥒','🧀','🧅','🌶️','🍟','🥑'];
export const stickers = ['🌶️','🥑','🍋','🧄','🍄','🍍','🫒'];

// Cosmetic progress only. No rewards or client timestamps enter the score API.
export class Orders {
  readonly ingredients = ingredients;
  readonly stickers = stickers;
  readonly album = signal(false);
  readonly served = signal(0);
  readonly taps = signal(0);
  readonly step = signal(0);
  readonly missed = signal(false);
  readonly collection = signal(0);
  readonly day = signal(0);
  readonly required = computed(() => 12 + this.served() * 6);
  readonly ready = computed(() => this.taps() >= this.required());
  readonly recipe = computed(() => {
    const seed = this.day() + 3 * this.served();
    return Array.from({length:3 + this.served()}, (_,i) => (seed + i * (1 + seed % 5)) % 7);
  });
  readonly choices = computed(() => [...new Set(this.recipe())].sort((a,b)=>a-b));
  private key = '';
  private date = '';
  private ends = 0;
  private player = -1;

  start(id:number, now = new Date()) {
    if (id === this.player && now.getTime() < this.ends) return;
    this.player = id;
    this.key = 'kb.orders.v1.' + id;
    this.date = now.toDateString();
    this.day.set(now.getDay());
    this.ends = new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
    this.collection.set(0);
    this.served.set(0);
    this.reset();
    try {
      const value = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      this.collection.set(value?.collection & 127);
      if (value?.date === this.date && [1,2,3].includes(value.served)) this.served.set(value.served);
    } catch {}
  }
  private reset() {
    this.step.set(0);
    this.missed.set(false);
    this.taps.set(0);
  }
  cut(id:number) {
    if (this.player !== id || Date.now() >= this.ends) this.start(id);
    if (this.served() < 3 && !this.ready()) this.taps.update(n=>n+1);
  }
  has(i:number) { return !!(this.collection() & (1 << i)); }
  add(index:number) {
    if (Date.now() >= this.ends) return this.start(this.player);
    if (!this.ready() || this.served() >= 3) return;
    this.missed.set(index !== this.recipe()[this.step()]);
    if (this.missed()) return;
    this.step.update(n=>n+1);
    if (this.step() !== this.recipe().length) return;
    this.served.update(n=>n+1);
    if (this.served() === 3) this.collection.update(bits=>bits | (1 << this.day()));
    this.reset();
    try {
      localStorage.setItem(this.key,JSON.stringify({date:this.date,served:this.served(),collection:this.collection()}));
    } catch {}
  }
}
