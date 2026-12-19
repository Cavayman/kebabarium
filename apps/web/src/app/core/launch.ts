// Classify locally, never upload referrer URLs, invite fragments or raw campaign values.
export function channelFor(search:string, referrer:string) {
  const query=new URLSearchParams(search);
  const source=query.get('utm_source')?.toLowerCase();
  const paid=/^(paid|cpc|ppc|paid_social|cpm)$/.test(query.get('utm_medium')?.toLowerCase()??'') || query.has('gclid');
  let domain='';
  try { domain=new URL(referrer).hostname; } catch {}
  const from=(host:string)=>domain===host || domain.endsWith('.'+host);
  if(source==='threads' || (!source && (from('threads.com')||from('threads.net'))))
    return paid?'threads-ads':'threads';
  if(paid) return 'ads';
  if(source==='telegram'||(!source && (from('t.me')||from('telegram.org')))) return 'telegram';
  if(source==='instagram'||(!source && from('instagram.com'))) return 'instagram';
  if(source==='facebook'||(!source && from('facebook.com'))) return 'facebook';
  if(source==='chatgpt'||source==='chatgpt.com'||(!source && ['chatgpt.com','perplexity.ai','claude.ai','gemini.google.com','copilot.microsoft.com'].some(from))) return 'ai';
  if(!source && ['google.com','google.com.ua','bing.com','duckduckgo.com'].some(from)) return 'search';
  return source || (domain && !from('kebabarium.com')) ? 'other':'direct';
}

// One visit and at most one conversion per tab per UTC day. No visitor IDs.
export class LaunchCounts {
  private channel = 'direct';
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
      this.channel = channelFor(location.search, document.referrer);
      try {
        if (saved === today || saved === today + '.play') this.channel = sessionStorage.getItem('kb.source') ?? 'legacy';
        else sessionStorage.setItem('kb.source',this.channel);
      } catch {}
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
      method: 'POST', headers: { 'X-Requested-With': 'kebabarium', 'X-KB-Source': this.channel },
      keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
    }).catch(() => {});
  }
}
export const launch = new LaunchCounts();
