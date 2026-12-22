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

type Action = 'visit'|'play'|'place'|'near'|'create'|'join'|'return';
const todayUTC = () => new Date().toISOString().slice(0,10);
function allowed() {
  return location.hostname==='kebabarium.com' && !location.pathname.startsWith('/admin') &&
    navigator.doNotTrack!=='1' && !(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl;
}

// Each action contributes once per tab and UTC day. Flush on departure too.
export class LaunchCounts {
  private channel='direct';
  private day='';
  private seen=new Set<string>();
  private pending=new Set<Action>();
  private timer?:ReturnType<typeof setTimeout>;
  private hidden=()=>{ if(document.hidden) this.flush(); };

  record(action:Action='visit') {
    if (!allowed()) return;
    const today=todayUTC();
    if(this.day!==today) {
      this.flush();
      this.day=today;
      this.channel=channelFor(location.search,document.referrer);
      this.seen.clear();
      try {
        const last=sessionStorage.getItem('kb.launch');
        if(last===today || last===today+'.play') {
          this.channel=sessionStorage.getItem('kb.source')??'legacy';
          this.seen=new Set((sessionStorage.getItem('kb.actions')??'visit').split(','));
          if(last===today+'.play') this.seen.add('play');
        } else sessionStorage.setItem('kb.source',this.channel);
      } catch {}
      if(!this.seen.has('visit')) {
        this.queue('visit');
        try {
          const previous=localStorage.getItem('kb.lastDay');
          if(previous===new Date(Date.parse(today)-86400000).toISOString().slice(0,10)) this.queue('return');
          localStorage.setItem('kb.lastDay',today);
        } catch {}
      }
    }
    this.queue(action);
  }

  private queue(action:Action) {
    if(this.seen.has(action)) return;
    this.seen.add(action);
    this.pending.add(action);
    if(this.timer!==undefined) return;
    document.addEventListener('visibilitychange',this.hidden);
    window.addEventListener('pagehide',this.flush);
    this.timer=setTimeout(this.flush,30000);
  }

  flush=()=>{
    if(!this.pending.size) return;
    clearTimeout(this.timer);
    this.timer=undefined;
    document.removeEventListener('visibilitychange',this.hidden);
    window.removeEventListener('pagehide',this.flush);
    const events=[...this.pending].join(',');
    this.pending.clear();
    if(!allowed()) return;
    try {
      sessionStorage.setItem('kb.launch',this.day+(this.seen.has('play')?'.play':''));
      sessionStorage.setItem('kb.actions',[...this.seen].join(','));
    } catch {}
    void fetch('/api/launch/batch',{
      method:'POST',headers:{'X-Requested-With':'kebabarium','X-KB-Source':this.channel,'X-KB-Actions':events,'X-KB-Day':this.day},
      keepalive:true,credentials:'omit',referrerPolicy:'no-referrer',
    }).catch(()=>{});
  };
}
export const launch = new LaunchCounts();
