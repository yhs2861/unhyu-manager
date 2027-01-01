import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/port/viewerGeometry.ts',import.meta.url),'utf8');
const m=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText).toString('base64'));
const image={w:1440,h:3120},viewport={w:390,h:730},fit=m.fitImage(image,viewport);
const raster=m.viewportRaster(viewport,3);
assert.deepEqual(raster,{w:1170,h:2190});
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,a+' != '+b);
const full=m.originalSourceCrop(image,viewport,raster,fit,m.neutralView);
assert.ok(full);
near(full.sx,0);near(full.sy,0);near(full.sw,image.w);near(full.sh,image.h);
near(full.dh,raster.h);
assert.ok(full.dx>0);assert.ok(full.dw<raster.w);
// At native 1:1 device-pixel viewing, one source pixel corresponds to one
// canvas pixel; a zoomed viewport is a crop, not a low-res thumbnail stretch.
const nativeScale=image.h/(fit.h*3),nativeView={scale:nativeScale,x:0,y:0};
const native=m.originalSourceCrop(image,viewport,raster,fit,nativeView);
near(native.sw,native.dw);near(native.sh,native.dh);
const maximum=m.boundView({scale:8,x:0,y:0},fit,viewport);
const crop=m.originalSourceCrop(image,viewport,raster,fit,maximum);
assert.ok(crop.sw<image.w/4&&crop.sh<image.h/6);
near(crop.dw,raster.w);near(crop.dh,raster.h);
const left=m.originalSourceCrop(image,viewport,raster,fit,m.pan(maximum,100000,100000,fit,viewport));
assert.ok(left.sx<0.2&&left.sy<0.2);
const right=m.originalSourceCrop(image,viewport,raster,fit,m.pan(maximum,-100000,-100000,fit,viewport));
assert.ok(Math.abs(right.sx+right.sw-image.w)<0.2);
assert.ok(Math.abs(right.sy+right.sh-image.h)<0.2);
const capped=m.viewportRaster({w:1920,h:1080},4);
assert.ok(capped.w*capped.h<=m.MAX_VIEWPORT_PIXELS);
assert.ok(capped.w<=m.MAX_VIEWPORT_DIMENSION&&capped.h<=m.MAX_VIEWPORT_DIMENSION);
assert.deepEqual(m.viewportRaster({w:0,h:0},3),{w:0,h:0});
// All zoom levels paint from exactly the same original image object; the
// draw target dimensions stay fixed and never grow with gesture magnification.
const calls=[],ctx={setTransform(...a){calls.push(['transform',...a]);},fillRect(...a){calls.push(['fill',...a]);},drawImage(...a){calls.push(['draw',...a]);},imageSmoothingQuality:'low'};
const fakeCanvas={width:0,height:0,getContext(){return ctx;}},original={type:'decoded untouched image'};
assert.equal(m.paintOriginalViewport(fakeCanvas,original,image,viewport,fit,m.neutralView,3),true);
assert.equal(m.paintOriginalViewport(fakeCanvas,original,image,viewport,fit,maximum,3),true);
assert.deepEqual([fakeCanvas.width,fakeCanvas.height],[1170,2190]);
assert.equal(ctx.imageSmoothingEnabled,true);
assert.equal(ctx.imageSmoothingQuality,'high');
const draws=calls.filter(x=>x[0]==='draw');
assert.equal(draws.length,2);assert.ok(draws.every(x=>x[1]===original));
near(draws[0][4],image.w);near(draws[0][5],image.h);
assert.ok(draws[1][4]<draws[0][4]&&draws[1][5]<draws[0][5]);
assert.equal(m.paintOriginalViewport({width:0,height:0,getContext(){return null;}},original,image,viewport,fit,m.neutralView,3),false);
// Fallback also uses layout dimensions, with no transform scaling.
const rect=m.imageDisplayRect(maximum,fit,viewport);
near(rect.w,fit.w*8);near(rect.h,fit.h*8);
console.log('TOP 원본 DPR 3 직접 렌더링·1:1 픽셀·최대 확대/이동·캔버스 메모리 한도·원본 동일 소스·안전한 폴백 검증 통과');
