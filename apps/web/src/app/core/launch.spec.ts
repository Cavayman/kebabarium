import { LaunchCounts, channelFor } from './launch';

describe('Launch counters', () => {
  afterEach(() => {
    sessionStorage.removeItem('kb.launch');
    sessionStorage.removeItem('kb.source');
    sessionStorage.removeItem('kb.actions');
    localStorage.removeItem('kb.lastDay');
    vi.unstubAllGlobals();
  });
  it('counts a visit and a first cut only once across reloads', () => {
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/lviv'});
    const send = vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch', send);
    const counts = new LaunchCounts();
    counts.record();
    counts.record('play');
    counts.record('place');
    counts.record('place');
    counts.flush();
    const reload=new LaunchCounts();
    reload.record('play');
    reload.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].headers['X-KB-Actions']).toBe('visit,play,place');
    expect(send.mock.calls[0]![1]).toMatchObject({credentials:'omit',referrerPolicy:'no-referrer'});
  });
  it('attributes the first cut to Threads even after navigation',()=>{
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/sumy',search:'?utm_source=threads&utm_campaign=launch'});
    const send=vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch',send);
    const first=new LaunchCounts();
    first.record();first.flush();
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/cut'});
    const next=new LaunchCounts();
    next.record('play');next.flush();
    expect(send.mock.calls.map(c=>c[1].headers['X-KB-Source'])).toEqual(['threads','threads']);
    expect(channelFor('?utm_source=threads&utm_medium=paid_social','')).toBe('threads-ads');
    expect(channelFor('', 'https://www.google.com/search?q=place')).toBe('search');
    expect(channelFor('?utm_source=chatgpt.com','')).toBe('ai');
    expect(channelFor('', 'https://notthreads.com/')).toBe('other');
    expect(channelFor('?utm_source=unknown-name','')).toBe('other');
  });
  it('flushes once on departure and counts consecutive browser days independently of tabs',()=>{
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/lviv',search:''});
    localStorage.setItem('kb.lastDay',new Date(Date.now()-86400000).toISOString().slice(0,10));
    const send=vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch',send);
    const counts=new LaunchCounts();
    counts.record('near');counts.record('near');counts.record('join');
    expect(send).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pagehide'));
    counts.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].headers['X-KB-Actions']).toBe('visit,return,near,join');
    sessionStorage.removeItem('kb.launch');
    const second=new LaunchCounts();
    second.record();second.flush();
    expect(send.mock.calls[1]![1].headers['X-KB-Actions']).toBe('visit');
  });
  it('honours opt-out signals and skips the old domain', () => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    vi.stubGlobal('location',{hostname:'kebabarium.oleg-kotsik.workers.dev',pathname:'/lviv'});
    new LaunchCounts().record('play');
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/lviv'});
    vi.stubGlobal('navigator',{globalPrivacyControl:true});
    new LaunchCounts().record('play');
    expect(send).not.toHaveBeenCalled();
  });
});
