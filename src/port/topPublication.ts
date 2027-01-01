import {dateKst,type Plan} from './model';
import {dayOffset,validDay} from './topGrid';
export const CHUNK_BYTES=480*1024;
export const MAX_IMAGE_BYTES=5*1024*1024;
export const MAX_CHUNKS=Math.ceil(MAX_IMAGE_BYTES/CHUNK_BYTES);
export type TopPublication={revision:string;sourceDate:string;updatedAt:string;days:string[];mime:string;size:number;chunks:number};
export function upcomingDays(days:string[],today=dateKst()){
 return [...new Set(days.filter(d=>validDay(d)&&d>=today&&d<=dayOffset(today,6)))].sort().slice(0,7);
}
export function validPublication(v:unknown):v is TopPublication{
 const p=v as TopPublication;
 return !!p&&typeof p.revision==='string'&&/^[a-f0-9-]{36}$/.test(p.revision)&&validDay(p.sourceDate)&&Number.isFinite(Date.parse(p.updatedAt))&&Array.isArray(p.days)&&p.days.length>=1&&p.days.length<=7&&p.days.every(validDay)&&new Set(p.days).size===p.days.length&&p.days.every((d,i)=>i===0||d===dayOffset(p.days[0],i))&&['image/jpeg','image/png','image/webp'].includes(p.mime)&&Number.isInteger(p.size)&&p.size>0&&p.size<=MAX_IMAGE_BYTES&&p.chunks===Math.ceil(p.size/CHUNK_BYTES);
}
export type TopNotice=Pick<TopPublication,'revision'|'updatedAt'>;
// The original image revision must stay unchanged when a single day's plan is edited.
// Derive a stable read receipt from that image revision and the latest plan edit.
export function noticeFor(meta:TopPublication,plans:Plan[]):TopNotice{
 const changed=plans.filter(p=>meta.days.includes(p.date)&&p.sourceDate===meta.sourceDate&&Number.isFinite(Date.parse(p.updatedAt))&&Date.parse(p.updatedAt)>Date.parse(meta.updatedAt)).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
 if(!changed)return {revision:meta.revision,updatedAt:meta.updatedAt};
 const stamp=Date.parse(changed.updatedAt).toString(16).padStart(12,'0').slice(-12);
 return {revision:meta.revision.slice(0,24)+stamp,updatedAt:changed.updatedAt};
}
export function isUnread(p:TopNotice|null,seen:string|null){return !!p&&p.revision!==seen;}
export type ManualEditVersion={planUpdatedAt:string|null;topRevision:string|null};
export function assertManualEdit(p:Plan,current:Plan|undefined,meta:TopPublication|null,expected:ManualEditVersion){
 if((current?.updatedAt??null)!==expected.planUpdatedAt||(meta?.revision??null)!==expected.topRevision)throw new Error('편집 중 최신 작업표가 갱신되었습니다. 닫고 다시 열어 주세요.');
 if(meta&&(!meta.days.includes(p.date)||p.sourceDate!==meta.sourceDate))throw new Error('최신 TOP 날짜 범위 안에서만 직접 수정할 수 있습니다.');
 if(current&&current.sourceDate!==p.sourceDate)throw new Error('직접 수정은 기존 TOP 작성일을 변경할 수 없습니다.');
}
export function nextUpdatedAt(...times:(string|undefined)[]){
 return new Date(Math.max(Date.now(),...times.map(v=>v&&Number.isFinite(Date.parse(v))?Date.parse(v)+1:0))).toISOString();
}
export function updateLabel(iso:string){
 return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(iso));
}
export async function prepareCapture(file:File,plans:Plan[],updatedAt:string){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<=0||file.size>MAX_IMAGE_BYTES)throw new Error('원본 보기 저장은 JPEG·PNG·WebP 5MB 이하 사진을 지원합니다.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const parts:Uint8Array[]=[];for(let p=0;p<bytes.length;p+=CHUNK_BYTES)parts.push(bytes.slice(p,p+CHUNK_BYTES));
 const meta:TopPublication={revision:crypto.randomUUID(),sourceDate:plans[0].sourceDate,updatedAt,days:plans.map(p=>p.date).sort(),mime:file.type,size:bytes.length,chunks:parts.length};
 if(!validPublication(meta))throw new Error('상단 작업표의 최대 7일 연속 날짜를 확인하세요.');
 return {meta,parts};
}
export function assembleCapture(meta:TopPublication,parts:{revision:string;bytes:Uint8Array}[]){
 if(parts.length!==meta.chunks||parts.some((p,i)=>p.revision!==meta.revision||p.bytes.length!==(i===meta.chunks-1?meta.size-CHUNK_BYTES*i:CHUNK_BYTES)))throw new Error('새 캡처가 갱신되었습니다. 다시 열어주세요.');
 const bytes=new Uint8Array(meta.size);parts.forEach((p,i)=>bytes.set(p.bytes,i*CHUNK_BYTES));
 return new Blob([bytes],{type:meta.mime});
}
export function demoImage(mode:'read'|'write',revision:string,blob?:Blob):Promise<Blob|null>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('unhyu-top-demo-v1',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('image');
  req.onerror=()=>reject(new Error('테스트 원본 저장소를 열 수 없습니다.'));
  req.onsuccess=()=>{const db=req.result,tx=db.transaction('image',mode==='write'?'readwrite':'readonly'),s=tx.objectStore('image');
   let result:Blob|null=null;
   if(mode==='write'){s.clear();s.put(blob,revision);}else{const r=s.get(revision);r.onsuccess=()=>{result=r.result??null;};}
   tx.oncomplete=()=>{db.close();resolve(result);};tx.onerror=()=>{db.close();reject(new Error('테스트 원본 저장소 오류'));};
  };
 });
}
