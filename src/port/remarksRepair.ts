import type {Plan,Ship} from './model';
import {normalizeName,voyageNumber} from './nameEvidence';
import {mergeRemarks} from './topRemarks';
export type RemarkPatch={date:string;name:string;berth:number;topRemarks:NonNullable<Ship['topRemarks']>;topCellImage?:string};
export function repairRemarks(plan:Plan,patches:RemarkPatch[]){
 let updated=0,matched=0;const ships=plan.ships.map(s=>{
  const options=patches.filter(p=>p.date===plan.date&&p.berth===s.berth&&normalizeName(p.name)===normalizeName(s.name)&&(voyageNumber(s.name)===null||voyageNumber(p.name)===voyageNumber(s.name))&&!s.name.startsWith('선박명 미확인'));
  if(options.length!==1||s.arrivalOnly)return s;
  matched++;const p=options[0];
  // Never overwrite corrections or already-present notes; an old record has no topRemarks property.
  if(s.sourceHint==='관리자 수정'&&s.topRemarks?.length)return s;
  const notes=mergeRemarks([...(s.topRemarks??[]),...p.topRemarks],s.name),img=s.topCellImage||p.topCellImage;
  if(JSON.stringify(notes)===JSON.stringify(s.topRemarks??[])&&img===s.topCellImage&&s.topRemarks!==undefined)return s;
  updated++;return {...s,topRemarks:notes,...(img?{topCellImage:img}:{})};
 });return {plan:{...plan,ships},updated,matched};
}
