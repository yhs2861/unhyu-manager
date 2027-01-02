import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
const packageJson=JSON.parse(readFileSync('package.json','utf8'));
const html=readFileSync('dist/index.html','utf8'),sw=readFileSync('dist/sw.js','utf8');
const manifest=JSON.parse(readFileSync('dist/manifest.webmanifest','utf8'));
assert(sw.includes('unhyu-manager-'+packageJson.version+'-'));
assert(/[a-f0-9]{12}'/.test(sw.split('CACHE_NAME = ')[1].split(';')[0]),'Internal cache fingerprint');
assert(!sw.includes('__BUILD_VERSION__')&&!sw.includes('__BUILD_ASSETS__'));
for(const file of readdirSync('dist/assets').filter(v=>/^index-[\w-]+\.(js|css)$/.test(v))){
 assert(sw.includes('assets/'+file),'Core asset not precached');
 assert(html.includes('assets/'+file),'Core asset not referenced by HTML');
}
assert(existsSync('dist/branding/gwangyang-car-carrier-v1.webp'));
assert(manifest.start_url.includes('unhyu-manager')||manifest.start_url.includes('#'));
assert(!readdirSync('dist').some(name=>name.startsWith('qa-')));
assert(!sw.includes('firebaseio.com'),'No Firebase response caching');
console.log('Current version, required hashed entry assets and offline shell verified.');
