import { LaunchCounts, channelFor } from './launch';

describe('Launch counters', () => {
  afterEach(() => {
    sessionStorage.removeItem('kb.launch');
    sessionStorage.removeItem('kb.source');
    vi.unstubAllGlobals();
  });
  it('counts a visit and a first cut only once across reloads', () => {
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/lviv'});
    const send = vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch', send);
    const counts = new LaunchCounts();
    counts.record();
    counts.record(true);
    new LaunchCounts().record(true);
    expect(send.mock.calls.map(c=>c[0])).toEqual(['/api/launch/visit','/api/launch/play']);
    expect(send.mock.calls[0]![1]).toMatchObject({credentials:'omit',referrerPolicy:'no-referrer'});
  });
  it('attributes the first cut to Threads even after navigation',()=>{
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/sumy',search:'?utm_source=threads&utm_campaign=launch'});
    const send=vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch',send);
    new LaunchCounts().record();
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/cut'});
    new LaunchCounts().record(true);
    expect(send.mock.calls.map(c=>c[1].headers['X-KB-Source'])).toEqual(['threads','threads']);
    expect(channelFor('?utm_source=threads&utm_medium=paid_social','')).toBe('threads-ads');
    expect(channelFor('', 'https://www.google.com/search?q=place')).toBe('search');
    expect(channelFor('?utm_source=chatgpt.com','')).toBe('ai');
    expect(channelFor('', 'https://notthreads.com/')).toBe('other');
    expect(channelFor('?utm_source=unknown-name','')).toBe('other');
  });
  it('honours opt-out signals and skips the old domain', () => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    vi.stubGlobal('location',{hostname:'kebabarium.oleg-kotsik.workers.dev',pathname:'/lviv'});
    new LaunchCounts().record(true);
    vi.stubGlobal('location',{hostname:'kebabarium.com',pathname:'/lviv'});
    vi.stubGlobal('navigator',{globalPrivacyControl:true});
    new LaunchCounts().record(true);
    expect(send).not.toHaveBeenCalled();
  });
});
