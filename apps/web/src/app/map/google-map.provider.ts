import { setOptions, importLibrary } from '@googlemaps/js-api-loader';
import { fastWebGL2 } from './webgl';
import type { City, PlaceSummary, RuntimeConfig } from '@kebabarium/shared';
import { metersPerPixel, type LngLat, type MapProvider, type PlacesOptions } from './map-provider';

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

let mapsLibrary:Promise<google.maps.MapsLibrary>|undefined;
export function loadGoogleMap(key:string) {
  return mapsLibrary??=Promise.resolve().then(()=>{
    setOptions({key,v:'weekly',language:document.documentElement.lang || 'uk'});
    return importLibrary('maps');
  }).catch(error=>{mapsLibrary=undefined;throw error;});
}

/** Google can silently fall back to raster. OverlayView exposes the container
 * projection on both renderers without sharing Google's WebGL context. */
export class GoogleMapProvider implements MapProvider {
  private map!: google.maps.Map;
  private overlay?: google.maps.OverlayView;
  private projection?: google.maps.MapCanvasProjection;
  private plates: google.maps.Circle[] = [];
  private mapCb?: (c: LngLat) => void;
  private moveCbs = new Set<() => void>();
  private flight = 0;
  firstTiles?:Promise<void>;

  constructor(private readonly config: RuntimeConfig | null) {}

  async init(el: HTMLElement, city: City, columns = false): Promise<void> {
    if (!this.config?.mapsBrowserKey) throw new Error('Google Maps key is not configured');
    const { Map, OverlayView, RenderingType } = await loadGoogleMap(this.config.mapsBrowserKey);
    this.map = new Map(el, {
      mapId: this.config.mapId ?? undefined,
      center: city.center,
      zoom: city.zoom + 1,
      renderingType: fastWebGL2() ? RenderingType.VECTOR : RenderingType.RASTER,
      ...(columns && fastWebGL2() ? { heading: -18, tilt: 58 } : {}),
      tiltInteractionEnabled: true,
      headingInteractionEnabled: true,
      colorScheme: google.maps.ColorScheme.DARK,
      disableDefaultUI: true,
      clickableIcons: false,
      gestureHandling: 'greedy',
      keyboardShortcuts: true,
      backgroundColor: '#41344f',
    });
    const fire = () => this.moveCbs.forEach(cb => cb());
    const overlay = this.overlay = new OverlayView();
    overlay.onAdd = () => {};
    overlay.onRemove = () => { this.projection = undefined; };
    overlay.draw = () => {
      this.projection = overlay.getProjection();
      fire();
    };
    this.map.addListener('click', (e: google.maps.MapMouseEvent) => {
      if (e.latLng) this.mapCb?.(e.latLng.toJSON());
    });
    // OverlayView.draw supplies the projection of the actual painted camera.
    // Camera property events can fire several times with the previous projection.
    this.map.addListener('idle', fire);
    const ready = new Promise<void>(resolve => google.maps.event.addListenerOnce(this.map, 'idle', () => resolve()));
    // idle can precede the raster imagery. Keep the interactive directory
    // until tiles are present while actors and controls initialize in parallel.
    this.firstTiles=new Promise<void>(resolve=>{
      const timer=setTimeout(resolve,3500);
      google.maps.event.addListenerOnce(this.map,'tilesloaded',()=>{
        clearTimeout(timer);
        resolve();
      });
    });
    overlay.setMap(this.map);
    await ready;
  }

  private vector(): boolean {
    return this.map.getRenderingType() === google.maps.RenderingType.VECTOR;
  }

  setPlaces(_places: PlaceSummary[], opts: PlacesOptions = {}): void {
    const plates = opts.plates ?? [];
    for (const circle of this.plates.splice(plates.length)) circle.setMap(null);
    plates.forEach(({ center, radiusM }, i) => {
      const circle = this.plates[i] ??= new google.maps.Circle({
        map: this.map, clickable: false, strokeColor: '#ffa050', strokeOpacity: .59,
        strokeWeight: 1.5, fillColor: '#ff8c32', fillOpacity: .1,
      });
      circle.setOptions({ center, radius: radiusM });
    });
  }

  setPerspective(columns: boolean): void {
    if (this.vector()) this.map.moveCamera({ heading: columns ? -18 : 0, tilt: columns ? 58 : 0 });
  }

  // MapComponent owns the 3D canvas, hit testing and fallback markers.
  growColumns(): void {}
  columnHeightPx(): number { return 0; }
  onPlaceClick(): void {}

  center(): LngLat { return this.map.getCenter()!.toJSON(); }

  async flyTo(c: LngLat, zoom: number, pitch?: number, ms = 1600): Promise<void> {
    const flight = ++this.flight;
    if (!this.vector()) {
      this.map.setZoom(Math.round(zoom + 1));
      this.map.panTo(c);
      return;
    }
    const from = { ...this.map.getCenter()!.toJSON(), zoom: this.zoom(), tilt: this.pitch() };
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const step = (now: number) => {
        if (flight !== this.flight) return resolve();
        const k = easeInOut(Math.min(1, (now - start) / Math.max(1, ms)));
        this.map.moveCamera({
          center: { lat: from.lat + (c.lat - from.lat) * k, lng: from.lng + (c.lng - from.lng) * k },
          zoom: from.zoom + (zoom + 1 - from.zoom) * k,
          tilt: from.tilt + ((pitch ?? from.tilt) - from.tilt) * k,
        });
        if (k < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  onMapClick(cb: (c: LngLat) => void): void { this.mapCb = cb; }
  onMove(cb: () => void): () => void {
    this.moveCbs.add(cb);
    return () => this.moveCbs.delete(cb);
  }

  groupingPlane() {
    // Perspective foreshortening changes with the screen row during a pan.
    // Cluster on the tangent plane at the camera centre, draw at the real projection.
    const unit=256*2**this.zoom()/360;
    const angle=this.bearing()*Math.PI/180;
    const cos=Math.cos(angle),sin=Math.sin(angle),tilt=Math.cos(this.pitch()*Math.PI/180);
    return (c:LngLat)=>{
      const east=c.lng*unit;
      const south=-Math.asinh(Math.tan(c.lat*Math.PI/180))*180/Math.PI*unit;
      return {x:east*cos+south*sin,y:(south*cos-east*sin)*tilt};
    };
  }

  project(c: LngLat) {
    const point = this.projection?.fromLatLngToContainerPixel({ lat: c.lat, lng: c.lng });
    return point ?? { x: -9999, y: -9999 };
  }

  metersToPixels(m: number, at: LngLat): number {
    return m / metersPerPixel(at.lat, this.zoom() - 1);
  }
  zoom(): number { return this.map.getZoom() ?? 13; }
  bearing(): number { return this.map.getHeading() ?? 0; }
  pitch(): number { return this.map.getTilt() ?? 0; }

  destroy(): void {
    this.flight++;
    this.overlay?.setMap(null);
    this.plates.forEach(circle => circle.setMap(null));
    this.moveCbs.clear();
    if (this.map) google.maps.event.clearInstanceListeners(this.map);
  }
}
