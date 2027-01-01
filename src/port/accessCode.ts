// 20 characters from a 32-symbol alphabet = 100 random bits.
// The shared invitation code never appears in app source, public data or logs.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function normalizeAccessCode(raw:string):string{
 return raw.toUpperCase().replace(/[\s-]/g,'');
}
export function validAccessCode(raw:string):boolean{
 return /^[A-HJ-NP-Z2-9]{20}$/.test(normalizeAccessCode(raw));
}
export function generateAccessCode():string{
 const bytes=crypto.getRandomValues(new Uint8Array(20));
 const code=Array.from(bytes,b=>alphabet[b&31]).join('');
 return code.match(/.{5}/g)!.join('-');
}
export async function accessCodeProof(raw:string):Promise<string>{
 if(!validAccessCode(raw))throw new Error('접속코드 20자리를 확인해 주세요.');
 const digest=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizeAccessCode(raw)));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

// Self-entered display name, not a legal-identity verification.
export function normalizeStaffName(raw:string){return raw.trim().replace(/ +/g,' ');}
export function validStaffName(raw:string){
 const name=normalizeStaffName(raw);
 return name.length>=2&&name.length<=40&&/^[\p{L}\p{M}][\p{L}\p{M} .'-]*[\p{L}\p{M}]$/u.test(name);
}
