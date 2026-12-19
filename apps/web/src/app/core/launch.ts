// One visit and at most one conversion per tab per UTC day. No visitor IDs.
export class LaunchCounts {
  private day = '';
  private played = false;

  record(play = false) {
    if (location.hostname !== 'kebabarium.com' || location.pathname.startsWith('/admin') ||
        navigator.doNotTrack === '1' || (navigator as Navigator & {globalPrivacyControl?: boolean}).globalPrivacyControl) return;
    const today = new Date().toISOString().slice(0,10);
    const key = 'kb.launch';
    if (this.day !== today) {
      this.day = today;
      let saved = '';
      try { saved = sessionStorage.getItem(key) ?? ''; } catch {}
      this.played = saved === today + '.play';
      if (!this.played && saved !== today) this.send('visit', key, today);
    }
    if (play && !this.played) {
      this.played = true;
      this.send('play', key, today + '.play');
    }
  }

  private send(event: string, key: string, value: string) {
    try { sessionStorage.setItem(key, value); } catch {}
    void fetch('/api/launch/' + event, {
      method: 'POST', headers: { 'X-Requested-With': 'kebabarium' },
      keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
    }).catch(() => {});
  }
}
export const launch = new LaunchCounts();
