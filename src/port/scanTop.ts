import type {TopGrid,Box} from './topGrid';
import type {LowerRaw} from './topMatch';
import {matchName,nameDictionary,selectName,editDistance,normalizeName,partialUpperName,partialOfKnown,readVoyage,voyageName,voyageNumber,selectUpperSuffix} from './nameEvidence';
import {lowerGrid} from './lowerGrid';
import {singleQuantityDictionary,singleDirection,resolveQuantityEvidence,ancillaryCount} from './quantityEvidence';
import {parseVoyage,parseTimeEvidence} from './lowerEvidence';
import {pickRemark,mergeRemarks,isBunker,isCargoOrName,type Remark} from './topRemarks';
import {inkLines,textBands,tightText,trimInk,whiteInk,channelInk,normalizeColumnBackground,recognizeNeural,recognizeTextLine,screenOverlay,type RGB,type NeuralReading} from './neuralOcr';
const tag=(rs:NeuralReading[],s:string)=>rs.map(r=>({...r,variant:s+r.variant}));
function closest(b:Box,lines:Box[]){return [...lines].sort((a,c)=>Math.abs(a.y+a.h/2-b.y-b.h/2)-Math.abs(c.y+c.h/2-b.y-b.h/2))[0];}
function dictionaryQty(q:{discharge:number|null;load:number|null;extra:boolean}){
 const {discharge:d,load:l}=q,out:string[]=[];
 if(d!==null&&l!==null){
  if(d===0&&l>0)out.push(l+'(L)',l+'(L) ',l+'L',String(l));
  else if(l===0&&d>0)out.push(d+'(D)',d+'D',String(d));
  else if(d>0&&l>0)out.push(d+'(D)/'+l+'(L)',d+'(D) / '+l+'(L)',d+'(D)/'+l+'+(L)',d+'/'+l,d+'(D)/'+l+'(L)/');
 }
 return out;
}
export async function readField(im:RGB,b:Box,kind:'name'|'cargo'|'eta'|'etb'|'etd'|'last',dict:string[]=[]){
 if(b.h<=7&&b.y>1&&b.y+b.h<im.height-2)b={...b,y:b.y-1,h:b.h+2};
 const lines=textBands(im,b),old=inkLines(im,b),band=closest(b,old)??closest(b,lines);if(!band)return [];
 let crop=kind==='name'?band:trimInk(im,band);
 // Use the original color crop first; multiple distinct renderings of the actual field.
 let results=await recognizeNeural(im,crop,'v6',kind==='cargo'?3:2);
 // The larger third recognizer is particularly accurate for the small lower-table digits.
 if(kind==='cargo'||kind==='name')results.push(...await recognizeNeural(im,crop,'v5',kind==='cargo'?3:2));
 const cleaned=closest(b,lines);
 const complete=()=>{
  if(kind==='name')return !!selectName(results,[],false);
  if(kind==='cargo'){const q=parseVoyage(results);return q.discharge!==null&&q.load!==null&&results.every(r=>r.confidence>=.85)&&new Set(results.map(r=>r.text.replace(/\s/g,''))).size===1;}
  const q=parseTimeEvidence(results,kind==='etb');return !!q.day&&!!q.time&&(kind!=='etb'||!!q.berth);
 };
 if(!complete()&&kind!=='cargo'&&kind!=='name')results.push(...await recognizeNeural(im,crop,'v5',2));
 if(!complete()&&cleaned)results.push(...tag(await recognizeTextLine(im,cleaned,2),'tight-'));
 if(kind==='name'&&!complete()&&dict.length){
  results.push(...tag(await recognizeNeural(im,crop,'v5',2,dict),'dictionary-'));
  if(cleaned)results.push(...tag(await recognizeNeural(im,cleaned,'v5',1,dict),'dictionary-tight-'));
 }
 if(kind==='cargo'&&!complete()){
  results.push(...await recognizeNeural(im,crop,'v4',3));
  if(parseVoyage(results).discharge===null||parseVoyage(results).load===null){const likelySingle=results.filter(r=>/^[0-9]{1,5}\(0\)$/i.test(r.text.replace(/\s/g,''))).length>=2?results.filter(r=>!r.text.includes('/')):results;const dict=singleQuantityDictionary(likelySingle);if(dict.length){const extra=tag(await recognizeNeural(im,crop,'v6',2,dict),'lower-direction-');results.push(...extra);const direct=singleDirection([...likelySingle,...extra]);if(direct){const field=direct.discharge===0?'L':'D',n=direct.discharge||direct.load;results.push(...results.filter(r=>r.candidate?.text===n+'('+field+')').map(r=>({...r,text:n+'('+field+')',variant:'grammatical-'+r.variant})));}}}
  if(!parseVoyage(results).discharge&&!parseVoyage(results).load&&cleaned)results.push(...tag(await recognizeNeural(im,cleaned,'v4',2),'tight-'));
 }else if(kind!=='name'&&kind!=='cargo'&&!complete())results.push(...await recognizeNeural(im,crop,'v4',2));
 // ETA revisions can appear in two separate lines. Use the bottom confirmed line
 // instead of mixing the digit votes of two different dates.
 if(kind==='eta'&&lines.length>=2){
  const ordered=lines.filter(l=>l.h>=3).sort((a,b)=>a.y-b.y),last=ordered[ordered.length-1];
  if(last&&last.y>(band.y+2)){
   let newer=await recognizeTextLine(im,last,3);
   if(!parseTimeEvidence(newer).day)newer.push(...await recognizeNeural(im,last,'v4',3));
   if(parseTimeEvidence(newer).day)results=newer;
  }
 }
 return results;
}
export async function scanTopTables(im:RGB,grid:TopGrid,progress:(n:number)=>void,prior:LowerRaw[]=[]){
 // Scan the seven-day upper work table first. Lower register is only a
 // bounded corroboration for ships already identified in the upper grid:
 // no lower-only arrivals, last-port departure, or equipment OCR.
 // ETA is read only for matched upper vessels so TOP and pilot POB can be compared.
 const occupied=grid.cells.filter(c=>c.occupied);
 let done=0;await scanUpperTables(im,grid,prior,()=>progress(Math.round(++done/Math.max(1,occupied.length)*65)));
 const hints=new Map(grid.cells.filter(c=>c.occupied&&(!c.name||partialOfKnown(c.name))).map(c=>[c,partialUpperName(c.nameReadings??[])]));
 const names=new Set(grid.cells.filter(c=>c.occupied).map(c=>normalizeName(hints.get(c)||(!partialOfKnown(c.name)?c.name:'')||'')).filter(Boolean));
 const rows=lowerGrid(im,grid).slice(0,20),lower:LowerRaw[]=[],clipped=grid.box.x<im.width*.025;
 const upperNames=grid.cells.filter(c=>c.occupied).map(c=>hints.get(c)||(!partialOfKnown(c.name)?c.name:'')).filter(Boolean);
 const dict=nameDictionary(upperNames,clipped);
 for(let i=0;i<rows.length&&names.size>0;i++){
  const row=rows[i];
  const nameReadings=await readField(im,row.name,'name',dict);
  const confirmed=selectName(nameReadings,upperNames,clipped);
  const suffixOnly=!confirmed&&clipped;const best=confirmed||(suffixOnly?selectUpperSuffix(nameReadings,upperNames):'');
  if(best&&names.has(normalizeName(best))){
   for(const [cell,hint] of hints)if((!cell.name||partialOfKnown(cell.name))&&normalizeName(hint)===normalizeName(best)){cell.name=best;cell.text=best+'\n'+cell.text;}
   const related=grid.cells.filter(c=>c.occupied&&normalizeName(c.name)===normalizeName(best));
   // The daily number is authoritative. Only read voyage cargo when the
   // upper quantities need a cross-check or span multiple days.
   const needCargo=related.some(c=>!c.quantityUnknown&&(()=>{const q=resolveQuantityEvidence(c.quantityReadings??[],[]);return q.discharge===null||q.load===null;})())||related.filter(c=>!c.quantityUnknown&&c.quantityReadings?.length).length>1;
   const etaReadings=await readField(im,row.eta,'eta'),etbReadings=await readField(im,row.etb,'etb'),etdReadings=await readField(im,row.etd,'etd');
   const quantityReadings=needCargo&&!suffixOnly?await readField(im,row.cargo,'cargo'):[];
   lower.push({name:voyageName(best,readVoyage(nameReadings,best,clipped)),eta:'',etb:'',etd:'',confidence:Math.round(Math.max(...nameReadings.map(v=>v.confidence),.5)*100),usable:true,nameReadings,etaReadings,etbReadings,etdReadings,quantityReadings,clipped,suffixOnly,rowIndex:i});
  }
  progress(Math.min(99,65+Math.round((i+1)/Math.max(1,rows.length)*34)));
 }
 return {grid,lowerRows:lower,lowerPhysicalRows:rows.length};
}
export async function scanUpperTables(im:RGB,grid:TopGrid,roster:LowerRaw[],bump:()=>void){
 const occupied=grid.cells.filter(c=>c.occupied);
 const known=roster.map(r=>selectName(r.nameReadings??[],[],!!r.clipped)||matchName(r.name,[],.65,!!r.clipped)).filter(Boolean);
 const names=nameDictionary(known),overlay=screenOverlay(im,grid.box);
 for(const cell of occupied){
  let source=im,b={...cell.box};cell.discharge=null;cell.load=null;cell.extra=false;
  if(overlay!==null&&overlay>b.x&&overlay<b.x+b.w){
   // A dark scrollbar in a screenshot is translucent. Normalize its actual
   // column background instead of chopping away the printed right-hand field.
   source=normalizeColumnBackground(im,cell.box);b={x:0,y:0,w:source.width,h:source.height};cell.occluded=true;
  }
  if(b.w<10){bump();continue;}
  const bands=textBands(source,b);const old=inkLines(source,b);let wrappedName=false;
  if(bands.length||old.length){
   const top=bands[0]??old[0];let nameReadings=await recognizeTextLine(source,top,2);nameReadings.push(...await recognizeNeural(source,top,'v6',2));
   if(old[0])nameReadings.push(...tag(await recognizeNeural(source,old[0],'v5',2),'wide-'));
   let best=selectName(nameReadings,known);
   if(!best&&!partialUpperName(nameReadings,known)){nameReadings.push(...tag(await recognizeNeural(source,top,'v5',2,names),'dictionary-'));if(old[0])nameReadings.push(...tag(await recognizeNeural(source,old[0],'v5',1,names),'dictionary-wide-'));best=selectName(nameReadings,known);}
   if(!best&&bands[1]){
    const second=await recognizeNeural(source,bands[1],'v6',2);
    const prefix=nameReadings.filter(r=>r.confidence>=.45&&/^[A-Za-z][A-Za-z .-]{2,30}$/.test(r.text.trim())).slice(0,4);
    const suffix=second.filter(r=>r.confidence>=.45&&/^[A-Za-z][A-Za-z .-]{2,30}(?:\d(?:st|nd|rd|th))?$/.test(r.text.trim())&&!/^(?:TBA|BUNKER|FEEDER|TOTAL)$/i.test(r.text.trim()));
    const joined=prefix.flatMap(a=>suffix.map(b=>({...a,text:a.text+' '+b.text,confidence:Math.min(a.confidence,b.confidence),variant:'joined-'+a.variant+'-'+b.variant,candidate:undefined})));
    nameReadings.push(...second.map(r=>({...r,variant:'second-name-'+r.variant})),...joined);
    best=selectName(joined,known);wrappedName=!!best;
   }
   cell.nameReadings=nameReadings;if(best){const detected=readVoyage(nameReadings,best);const prior=normalizeName(cell.name)===normalizeName(best)&&cell.confidence>=80?voyageNumber(cell.name):null;cell.name=voyageName(best,detected??prior);cell.text=cell.name+'\n'+cell.text;}else if(partialOfKnown(cell.name))cell.name='';
   const possible=roster.filter(r=>(selectName(r.nameReadings??[],[],!!r.clipped)||matchName(r.name,[],.65,!!r.clipped))===best);
   const qtyDict=possible.length===1?dictionaryQty(parseVoyage(possible[0].quantityReadings??[])):[];
   cell.quantityReadings=[];
   // Keep the quantity line separate from the vessel name, feeder and H&H remarks.
   const qtyIndex=wrappedName?2:1;const qtyBand=bands[qtyIndex]??old[qtyIndex];
   if(qtyBand){
    let rs=await recognizeTextLine(source,qtyBand,2);rs.push(...await recognizeNeural(source,qtyBand,'v6',3));
    const legacy=old.filter(l=>Math.abs((l.y+l.h/2)-(qtyBand.y+qtyBand.h/2))<=Math.max(3,b.h*.13))[0];
    if(legacy){rs.push(...tag(await recognizeNeural(source,legacy,'v5',3),'wide-'));rs.push(...tag(await recognizeNeural(source,legacy,'v6',2),'wide-'));}
    rs.push(...tag(await recognizeNeural(source,qtyBand,'v4',2),'tight-'));
    if(!rs.some(r=>/\d+\([DL]\)/.test(r.text)&&r.confidence>=.85)){const channel=channelInk(source,qtyBand),cb={x:0,y:0,w:channel.width,h:channel.height};rs.push(...tag(await recognizeNeural(channel,cb,'v6',2),'channel-'));}
    const orientation=singleQuantityDictionary(rs);
    if(orientation.length){
     // Use the constrained grammar solely to infer a printed D/L suffix.
     // Digits are still determined from independently recognized numeric prefixes.
     rs.push(...tag(await recognizeNeural(source,qtyBand,'v6',2,orientation),'direction-'));
     if(legacy)rs.push(...tag(await recognizeNeural(source,legacy,'v5',2,orientation),'direction-wide-'));
     const direct=singleDirection(rs);if(direct){cell.discharge=direct.discharge;cell.load=direct.load;}
    }
    const tba=rs.filter(r=>editDistance(r.text.toUpperCase().replace(/[^A-Z]/g,''),'TBA')<=1&&r.confidence>.55).length>=2;
    if(!tba){cell.quantityReadings=rs;
      // Quantity line may be the third line when a vessel name wraps.
      const isNumeric=rs.some(r=>/\d{2,}/.test(r.text));
      if(!isNumeric&&bands[qtyIndex+1])cell.quantityReadings.push(...await recognizeTextLine(source,bands[qtyIndex+1],3,qtyDict));
    }else{cell.quantityUnknown=true;cell.discharge=null;cell.load=null;cell.extra=false;}
   }
  }
  // Read additional text in the upper colored cell only, preserving the
  // printed remarks without interpreting them as additional work quantities.
  const extra:Remark[]=[];
  const rawBands=textBands(source,b),oldBands=inkLines(source,b);
  const noteBands=rawBands.length>=oldBands.length?rawBands:oldBands;
  for(const line of noteBands.slice(wrappedName?3:2)){
   let rs=await recognizeNeural(source,line,'v6',2);
   let selected=pickRemark(rs);
   if(rs.every(r=>isBunker(r.text)))continue;
   if(!selected||selected.uncertain){rs.push(...tag(await recognizeNeural(source,line,'v5',1),'remark-wide-'));selected=pickRemark(rs);}
   if(selected&&!isCargoOrName(selected.text,cell.name))extra.push(selected);
  }
  // R can be printed on the same line as the D/L pair, rather than a
  // standalone note. It is separate and never added to the daily total.
  const rCount=ancillaryCount(cell.quantityReadings??[],'R');
  if(rCount!==null)extra.push({text:rCount+'(R)',uncertain:false});
  // The white service/company footer is not a cargo remark; do not OCR it.
  cell.remarks=mergeRemarks(extra,cell.name);
  delete cell.rCount;delete cell.hh;
  if(!cell.background&&!cell.leftColor&&!cell.rightColor&&!cell.name&&!(cell.quantityReadings??[]).some(r=>/\d{2,}/.test(r.text))&&!cell.nameReadings?.some(r=>/[A-Za-z]{4}/.test(r.text)&&r.confidence>.70))cell.occupied=false;
  bump();
 }
 return grid;
}
