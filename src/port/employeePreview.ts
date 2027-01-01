// Local, transient UI simulation. No Firebase writes, role changes, or shared read receipts.
export type EmployeePreviewState={account:string;seen:string|null}|null;
let state:EmployeePreviewState=null;
const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(cb=>cb());
export const previewSnapshot=()=>state;
export function subscribePreview(cb:()=>void){listeners.add(cb);return()=>{listeners.delete(cb);};}
export function previewFor(account:string,role:string){return role==='admin'&&account&&state?.account===account?state:null;}
export function beginPreview(account:string,role:string){if(!account||role!=='admin')return;state={account,seen:null};emit();}
export function seenPreview(account:string,role:string,revision:string){const current=previewFor(account,role);if(!current||!revision||current.seen===revision)return;state={account,seen:revision};emit();}
export function endPreview(account:string){if(state?.account===account){state=null;emit();}}
