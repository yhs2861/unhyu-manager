// Store only acknowledged device/account identifiers, never names or emails.
// The first complete roster establishes a baseline; subsequent new grants remain
// unread until confirmed, including those granted while the app was closed.
export type AlertMember={uid:string;role:string;name:string;access?:'code'};
export const memberAlertId=(m:AlertMember)=> (m.access==='code'?'code:':'google:')+m.uid;
export function reconcileStaffAlerts<T extends AlertMember>(previous:string[]|null,members:T[]){
 const readers=members.filter(m=>m.role==='reader');
 const active=new Set(readers.map(memberAlertId));
 const seen=previous===null?[...active]:[...new Set(previous.filter(id=>active.has(id)))];
 const known=new Set(seen);
 return {seen,unread:readers.filter(m=>!known.has(memberAlertId(m)))};
}
export function acknowledgeStaffAlerts(previous:string[],shown:AlertMember[]){
 return [...new Set([...previous,...shown.filter(m=>m.role==='reader').map(memberAlertId)])];
}
export const staffAlertKey=(uid:string)=>'unhyu-port-staff-alert-seen-v1:'+uid;
