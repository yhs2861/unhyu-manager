export type Point={x:number;y:number};
export type Size={w:number;h:number};
export type View={scale:number;x:number;y:number};
export const neutralView:View={scale:1,x:0,y:0};
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export function fitImage(image:Size,viewport:Size):Size{
 if(!image.w||!image.h||!viewport.w||!viewport.h)return {w:0,h:0};
 const ratio=Math.min(viewport.w/image.w,viewport.h/image.h);return {w:image.w*ratio,h:image.h*ratio};
}
export function boundView(view:View,fit:Size,viewport:Size):View{
 const scale=clamp(view.scale,1,8),mx=Math.max(0,(fit.w*scale-viewport.w)/2),my=Math.max(0,(fit.h*scale-viewport.h)/2);
 return {scale,x:clamp(view.x,-mx,mx),y:clamp(view.y,-my,my)};
}
export function zoomAround(view:View,next:number,from:Point,to:Point,fit:Size,viewport:Size):View{
 const scale=clamp(next,1,8),ratio=scale/view.scale;
 return boundView({scale,x:to.x-(from.x-view.x)*ratio,y:to.y-(from.y-view.y)*ratio},fit,viewport);
}
export function pinch(view:View,oldA:Point,oldB:Point,newA:Point,newB:Point,fit:Size,viewport:Size):View{
 const oldDistance=Math.hypot(oldA.x-oldB.x,oldA.y-oldB.y),newDistance=Math.hypot(newA.x-newB.x,newA.y-newB.y);
 if(oldDistance<2||newDistance<2)return view;
 const mid=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 return zoomAround(view,view.scale*newDistance/oldDistance,mid(oldA,oldB),mid(newA,newB),fit,viewport);
}
export function pan(view:View,dx:number,dy:number,fit:Size,viewport:Size):View{
 return boundView({...view,x:view.x+dx,y:view.y+dy},fit,viewport);
}

// Keep a sharp device-pixel backed viewport, without allocating a canvas the
// size of the zoomed image. 8MP/4096px ceilings also cover smaller iOS canvas
// limits; the phone's normal DPR=3 viewport stays well below either limit.
export const MAX_VIEWPORT_PIXELS=8_000_000;
export const MAX_VIEWPORT_DIMENSION=4096;
export function viewportRaster(viewport:Size,devicePixels:number):Size{
 if(viewport.w<=0||viewport.h<=0||!Number.isFinite(viewport.w)||!Number.isFinite(viewport.h))return {w:0,h:0};
 const density=Math.min(Number.isFinite(devicePixels)&&devicePixels>0?devicePixels:1,Math.sqrt(MAX_VIEWPORT_PIXELS/(viewport.w*viewport.h)),MAX_VIEWPORT_DIMENSION/viewport.w,MAX_VIEWPORT_DIMENSION/viewport.h);
 return {w:Math.max(1,Math.floor(viewport.w*density)),h:Math.max(1,Math.floor(viewport.h*density))};
}
export type DisplayRect=Size&Point;
export function imageDisplayRect(view:View,fit:Size,viewport:Size):DisplayRect{
 const w=fit.w*view.scale,h=fit.h*view.scale;
 return {x:(viewport.w-w)/2+view.x,y:(viewport.h-h)/2+view.y,w,h};
}
export type SourceCrop={sx:number;sy:number;sw:number;sh:number;dx:number;dy:number;dw:number;dh:number};
// Clip to the visible device-pixel area, then derive the matching rectangle
// in the decoded original. Zoom never reads a previously scaled raster.
export function originalSourceCrop(image:Size,viewport:Size,raster:Size,fit:Size,view:View):SourceCrop|null{
 if(!image.w||!image.h||!viewport.w||!viewport.h||!fit.w||!fit.h||!raster.w||!raster.h)return null;
 const rect=imageDisplayRect(view,fit,viewport),rx=raster.w/viewport.w,ry=raster.h/viewport.h;
 // Snap placement to a device pixel to avoid shifting/softening tiny text
 // solely because its position fell between two display pixels.
 const left=Math.round(rect.x*rx),top=Math.round(rect.y*ry),width=rect.w*rx,height=rect.h*ry;
 const dx=Math.max(0,left),dy=Math.max(0,top),dw=Math.min(raster.w,left+width)-dx,dh=Math.min(raster.h,top+height)-dy;
 if(dw<=0||dh<=0)return null;
 const sx=clamp((dx-left)/width*image.w,0,image.w),sy=clamp((dy-top)/height*image.h,0,image.h);
 const sw=clamp(dw/width*image.w,0,image.w-sx),sh=clamp(dh/height*image.h,0,image.h-sy);
 return sw>0&&sh>0?{sx,sy,sw,sh,dx,dy,dw,dh}:null;
}
export function paintOriginalViewport(canvas:HTMLCanvasElement,source:CanvasImageSource,image:Size,viewport:Size,fit:Size,view:View,dpr:number):boolean{
 const raster=viewportRaster(viewport,dpr),crop=originalSourceCrop(image,viewport,raster,fit,view);
 if(!crop)return false;
 if(canvas.width!==raster.w)canvas.width=raster.w;
 if(canvas.height!==raster.h)canvas.height=raster.h;
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)return false;
 ctx.setTransform(1,0,0,1,0,0);
 ctx.fillStyle='#0b1015';ctx.fillRect(0,0,raster.w,raster.h);
 ctx.imageSmoothingEnabled=true;if('imageSmoothingQuality' in ctx)ctx.imageSmoothingQuality='high';
 ctx.drawImage(source,crop.sx,crop.sy,crop.sw,crop.sh,crop.dx,crop.dy,crop.dw,crop.dh);
 return true;
}
