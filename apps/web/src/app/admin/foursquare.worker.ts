import type { City } from '@kebabarium/shared';
import { scanFoursquare } from './foursquare';

addEventListener(
  'message',
  ({ data }: MessageEvent<City['bbox'] | { box: City['bbox']; brands: string[] }>) => {
    const request = Array.isArray(data) ? scanFoursquare(data) : scanFoursquare(data.box, data.brands);
    void request.then(
      (rows) => postMessage(rows),
      () => postMessage(null),
    );
  },
);
