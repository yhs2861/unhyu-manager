import { spawnSync } from 'node:child_process';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const production = process.env.PORT_REQUIRE_LIVE_CONFIG === '1';
if (production) {
  const required=['VITE_PORT_FIREBASE_API_KEY','VITE_PORT_FIREBASE_AUTH_DOMAIN','VITE_PORT_FIREBASE_PROJECT_ID','VITE_PORT_FIREBASE_APP_ID','VITE_PORT_WEATHER_URL','VITE_PORT_PILOT_URL'];
  const missing=required.filter(key=>!process.env[key]?.trim());
  if (missing.length || process.env.VITE_PORT_DEMO==='1'||process.env.VITE_PORT_LIVE_TEST==='1'||process.env.PORT_PREVIEW_SITE==='1') {
    console.error('Release configuration invalid. Missing fields:', missing.join(', ')||'none; check demo/preview flags');
    process.exit(1);
  }
}
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] || '0', 10);
const args = [viteBin, 'build'];

if (nodeMajor >= 22) {
  args.push('--configLoader', 'native');
}

const result = spawnSync(process.execPath, args, {
  cwd: rootDir,
  stdio: 'inherit',
});

if (result.error) {
  throw result.error;
}

if(result.status!==0)process.exit(result.status??1);
const dist=path.join(rootDir,'dist');
const version=JSON.parse(readFileSync(path.join(rootDir,'package.json'),'utf8')).version;
const assets=readdirSync(path.join(dist,'assets')).filter(name=>/^index-[\w-]+\.(js|css)$/.test(name)).map(name=>'assets/'+name);
if(!assets.some(name=>name.endsWith('.js'))||!assets.some(name=>name.endsWith('.css')))throw new Error('Missing core app entry assets');
const sw=path.join(dist,'sw.js');
const template=readFileSync(sw,'utf8');
if(!template.includes('__BUILD_VERSION__')||!template.includes('/*__BUILD_ASSETS__*/ []'))throw new Error('Service worker build markers missing');
const buildFingerprint=createHash('sha256').update(JSON.stringify(readdirSync(path.join(dist,'assets')).sort())).update(template).update(readFileSync(path.join(dist,'index.html'))).update(readFileSync(path.join(dist,'manifest.webmanifest'))).digest('hex').slice(0,12);
writeFileSync(sw,template.replace('__BUILD_VERSION__',version+'-'+buildFingerprint).replace('/*__BUILD_ASSETS__*/ []',JSON.stringify(assets)));

