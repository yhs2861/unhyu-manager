import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {boundView,fitImage,neutralView,pan,pinch,zoomAround,imageDisplayRect,paintOriginalViewport,type Point,type Size,type View} from './viewerGeometry';
import './originalViewer.css';

type DecodedSource={url:string;image:HTMLImageElement;size:Size};

export function OriginalViewer({url,loading,error,close,retry,label}:{url:string;loading:boolean;error:string;close:()=>void;retry:()=>void;label:string}){
 const area=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),closeRef=useRef<HTMLButtonElement>(null),pointers=useRef(new Map<number,Point>()),viewRef=useRef<View>(neutralView);
 const [size,setSize]=useState<Size>({w:0,h:0}),[decoded,setDecoded]=useState<DecodedSource|null>(null),[view,setView]=useState<View>(neutralView),[decodeError,setDecodeError]=useState(''),[canvasFailed,setCanvasFailed]=useState(false),[decodeAttempt,setDecodeAttempt]=useState(0);
 const source=decoded?.url===url?decoded:null;
 const natural=source?.size??{w:0,h:0},fit=fitImage(natural,size);
 const set=(v:View)=>{viewRef.current=v;setView(v);};
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';closeRef.current?.focus();const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close();}};window.addEventListener('keydown',onKey);return()=>{document.body.style.overflow=old;window.removeEventListener('keydown',onKey);};},[close]);
 useEffect(()=>{const e=area.current;if(!e)return;const read=()=>setSize({w:e.clientWidth,h:e.clientHeight});read();const observer=new ResizeObserver(read);observer.observe(e);return()=>observer.disconnect();},[]);
 // Decode the untouched original Blob URL once. Keep neither a thumbnail
 // nor a fit-sized intermediate bitmap as the source for zooming.
 useEffect(()=>{
  setDecoded(null);setDecodeError('');setCanvasFailed(false);set(neutralView);pointers.current.clear();
  if(!url)return;
  let active=true;const img=new Image();img.decoding='async';
  img.onload=()=>{if(!active)return;const w=img.naturalWidth,h=img.naturalHeight;if(w&&h)setDecoded({url,image:img,size:{w,h}});else setDecodeError('원본 해상도를 확인하지 못했습니다.');};
  img.onerror=()=>{if(active)setDecodeError('이 원본 사진을 열 수 없습니다.');};img.src=url;
  return()=>{active=false;img.onload=null;img.onerror=null;img.removeAttribute('src');};
 },[url,decodeAttempt]);
 useEffect(()=>{set(boundView(viewRef.current,fit,size));},[fit.w,fit.h,size.w,size.h]);
 const ready=!!source&&!loading&&!error&&!decodeError;
 useLayoutEffect(()=>{
  if(!ready||!source||!canvas.current||canvasFailed||!fit.w||!fit.h)return;
  try{if(!paintOriginalViewport(canvas.current,source.image,natural,size,fit,view,window.devicePixelRatio||1))setCanvasFailed(true);}
  catch{setCanvasFailed(true);}
 },[ready,source,canvasFailed,natural.w,natural.h,size.w,size.h,fit.w,fit.h,view]);
 function point(e:PointerEvent<HTMLDivElement>):Point{const r=e.currentTarget.getBoundingClientRect();return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2};}
 function down(e:PointerEvent<HTMLDivElement>){if(e.pointerType==='mouse'&&e.button!==0)return;if(!ready)return;e.preventDefault();pointers.current.set(e.pointerId,point(e));try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}}
 function move(e:PointerEvent<HTMLDivElement>){const p=pointers.current,old=p.get(e.pointerId);if(!old)return;e.preventDefault();const next=point(e),other=[...p.entries()].find(([id])=>id!==e.pointerId);p.set(e.pointerId,next);
  if(other)set(pinch(viewRef.current,old,other[1],next,other[1],fit,size));
  else set(pan(viewRef.current,next.x-old.x,next.y-old.y,fit,size));
 }
 function up(e:PointerEvent<HTMLDivElement>){pointers.current.delete(e.pointerId);try{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}catch{}}
 const zoom=(n:number)=>set(zoomAround(viewRef.current,n,{x:0,y:0},{x:0,y:0},fit,size));
 const rect=imageDisplayRect(view,fit,size);
 return createPortal(<section className="top-fullscreen" role="dialog" aria-modal="true" aria-label="TOP 이미지 전체화면">
  <header className="top-fullscreen-header"><button type="button" ref={closeRef} onClick={close} aria-label="원본 닫기">✕</button><div><b>TOP 이미지</b><small>{label}</small>{source&&<small className="top-source-resolution">원본 해상도 {natural.w.toLocaleString('ko-KR')} × {natural.h.toLocaleString('ko-KR')}</small>}</div>{url?<a href={url} download="TOP-original">저장</a>:<span/>}</header>
  <div className="top-fullscreen-stage" ref={area} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onDoubleClick={()=>ready&&zoom(viewRef.current.scale>1.1?1:2.5)}>
   {loading||url&&!source&&!error&&!decodeError?<p role="status">원본 불러오는 중…</p>:error||decodeError?<div className="top-fullscreen-error"><p role="alert">{error||decodeError}</p><button type="button" onClick={decodeError?()=>setDecodeAttempt(n=>n+1):retry}>다시 불러오기</button></div>:ready&&(canvasFailed?<img className="top-source-fallback" alt="게시된 TOP 전체 원본 캡처" draggable={false} src={url} style={{left:rect.x,top:rect.y,width:rect.w,height:rect.h}}/>:<canvas className="top-source-canvas" ref={canvas} role="img" aria-label="게시된 TOP 전체 원본 캡처"/>)}
  </div>
  <footer className="top-fullscreen-toolbar"><span>두 손가락으로 확대·축소 · 드래그로 이동</span><div><button type="button" disabled={!ready||view.scale<=1} aria-label="원본 축소" onClick={()=>zoom(view.scale/1.5)}>−</button><button type="button" disabled={!ready} onClick={()=>set(neutralView)} aria-label="원본 크기 초기화" title="화면 맞춤">{Math.round(view.scale*100)}%</button><button type="button" disabled={!ready||view.scale>=8} aria-label="원본 확대" onClick={()=>zoom(view.scale*1.5)}>＋</button></div></footer>
 </section>,document.body);
}
