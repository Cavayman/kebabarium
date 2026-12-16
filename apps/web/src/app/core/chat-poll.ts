/** One request at a time. Quiet chats back off and hidden tabs stop completely. */
export class ChatPoll {
  private timer?: ReturnType<typeof setTimeout>;
  private delay = 5000;
  private pending = false;
  private stopped = false;

  constructor(private readonly read: (done: (active: boolean) => void) => void) {
    document.addEventListener('visibilitychange', this.visibility);
    this.run();
  }

  private visibility = () => {
    clearTimeout(this.timer);
    if (!document.hidden) this.run();
  };

  private run = () => {
    if (this.stopped || this.pending || document.hidden) return;
    this.pending = true;
    this.read(active => {
      this.pending = false;
      this.delay = active ? 5000 : Math.min(60000, this.delay * 2);
      if (!this.stopped && !document.hidden) this.timer = setTimeout(this.run, this.delay);
    });
  };

  active() {
    this.delay = 5000;
    if (this.stopped || document.hidden || this.pending) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(this.run, this.delay);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.visibility);
  }
}
