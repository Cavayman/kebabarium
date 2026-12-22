// Keep exactly one previous deployed module graph on this build machine.
// The manifest lives outside the public assets, and never includes restored files.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const out = join(dist, 'web/browser');
const manifest = join(dist, 'web/current-assets.json');
const previous = join(dist, 'last-release.json');
const hashed = /^(?:main|chunk|styles|polyfills|worker)-[a-zA-Z0-9_-]{8}\.(?:js|css)$/;
const list = path => JSON.parse(readFileSync(path, 'utf8')).filter(name => hashed.test(name));

if (process.argv[2] === 'remember') {
  const names = existsSync(manifest) ? list(manifest) : readdirSync(out).filter(name=>hashed.test(name));
  const folder = join(dist, 'release-assets');
  mkdirSync(folder,{recursive:true});
  for (const name of names) copyFileSync(join(out,name),join(folder,name));
  writeFileSync(previous,JSON.stringify(names));
} else {
  writeFileSync(manifest,JSON.stringify(readdirSync(out).filter(name=>hashed.test(name))));
  if(existsSync(previous)){
    for(const name of list(previous)){
      const src=join(dist,'release-assets',name);
      if(existsSync(src) && !existsSync(join(out,name))) copyFileSync(src,join(out,name));
    }
  }
}
