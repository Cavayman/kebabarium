import { afterEach, describe, expect, it, vi } from 'vitest';
import type { City, RuntimeConfig } from '@kebabarium/shared';

const maps = vi.hoisted(() => ({
  camera: vi.fn(), zoom: vi.fn(), pan: vi.fn(),
  project: vi.fn(() => ({ x: 128, y: 256 })),
  render: 'RASTER',
}));

vi.mock('@googlemaps/js-api-loader', () => ({
  setOptions: vi.fn(),
  importLibrary: async () => ({
    RenderingType: { VECTOR: 'VECTOR' },
    Map: class {
      addListener() {}
      getRenderingType() { return maps.render; }
      moveCamera = maps.camera;
      setZoom = maps.zoom;
      panTo = maps.pan;
    },
    OverlayView: class {
      draw!: () => void;
      onRemove!: () => void;
      getProjection() { return { fromLatLngToContainerPixel: maps.project }; }
      setMap(map: unknown) { if (map) this.draw(); else this.onRemove(); }
    },
  }),
}));

describe('Google camera fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('projects places and navigates on raster without vector camera operations', async () => {
    vi.stubGlobal('google', { maps: {
      ColorScheme: { DARK: 'dark' }, RenderingType: { VECTOR: 'VECTOR' },
      event: { addListenerOnce: (_: unknown, __: string, cb: () => void) => cb(), clearInstanceListeners: vi.fn() },
    }});
    // Spec files share a module cache, so another one may have loaded the real Google loader.
    vi.resetModules();
    const { GoogleMapProvider } = await import('./google-map.provider');
    const provider = new GoogleMapProvider({ mapsBrowserKey: 'test' } as RuntimeConfig);
    const center = { lat: 49.84, lng: 24.03 };
    await provider.init(document.createElement('div'), {center, zoom: 12} as City);
    provider.setPerspective(true);
    expect(provider.project(center)).toEqual({x:128,y:256});
    expect(maps.project).toHaveBeenCalledWith(center);
    await provider.flyTo(center, 15, 55);
    expect(maps.zoom).toHaveBeenCalledWith(16);
    expect(maps.pan).toHaveBeenCalledWith(center);
    expect(maps.camera).not.toHaveBeenCalled();
    maps.render = 'VECTOR';
    provider.setPerspective(true);
    expect(maps.camera).toHaveBeenCalledWith({heading:-18,tilt:58});
    provider.destroy();
  });
});
