import { LaunchCounts } from './launch';

describe('Launch counters', () => {
  afterEach(() => {
    sessionStorage.removeItem('kb.launch');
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
