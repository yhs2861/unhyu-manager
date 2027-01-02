import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const transpile=n=>ts.transpileModule(fs.readFileSync(new URL('../src/port/'+n+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;
const url=n=>'data:text/javascript;base64,'+Buffer.from(transpile(n)).toString('base64');
const urls={topGrid:url('topGrid'),quantityEvidence:url('quantityEvidence'),nameEvidence:url('nameEvidence'),lowerEvidence:url('lowerEvidence')};
const names=await import(urls.nameEvidence);
let src=transpile('topMatch');
for(const [name,u] of Object.entries(urls))src=src.replace("'./"+name+"'","'"+u+"'");
const match=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const readings=(text,confidence=.97)=>[
 {text,confidence,engine:'v5',variant:'color-pad'},
 {text,confidence,engine:'v5',variant:'white-color'},
 {text,confidence,engine:'v6',variant:'color'},
];
// Synthetic OCR readings: a wrapped first-line "Dong A" is not another vessel.
// Multiple direct readings of a full name must still be accepted.
assert.equal(names.selectName(readings('Dong A')),'');
assert.equal(names.partialUpperName(readings('Dong A')),'DONG A GLAUCOS');
assert.equal(names.selectName(readings('Dong A Glaucos-2nd')),'DONG A GLAUCOS');
assert.equal(names.selectName(readings('Blue Horizon')),'BLUE HORIZON');
assert.equal(names.selectName(readings('Glaucos-2nd')),'');
assert.equal(names.partialUpperName(readings('Glovis Sun')),'');
assert.equal(names.selectName(readings('Glovis Sun')),'GLOVIS SUN');
const color=[250,190,230];
const cell=(column,name='',options={})=>({column,berth:7,box:{x:column*100+2,y:100,w:96,h:40},occupied:true,text:name,name,discharge:null,load:null,extra:false,confidence:95,leftColor:color,rightColor:color,...options});
const g=cells=>({columns:7,sourceWidth:708,box:{x:0,y:80,w:700,h:100},cells});
const pilot=[{date:'2031-01-01',name:'GRAND EAGLE',berth:7,direction:'in',pob:'20:30'},{date:'2031-01-02',name:'DONG-A GLAUCOS',berth:7,direction:'out',pob:'22:00'}];
// Partial and full cells share a colored call. The printed name wins, even with
// a conflicting pilot entry, and the confirmed daily pair is not altered.
const actualLike=g([cell(1,'DONG A',{nameReadings:readings('Dong A'),quantityUnknown:true}),cell(2,'DONG A GLAUCOS',{quantityUnknown:true}),cell(3,'DONG A GLAUCOS',{quantityReadings:readings('1420(D)/2632+@(L)')})]);
const baseline=match.matchTop(actualLike,'2030-12-30',[]);
assert.deepEqual(baseline.map(c=>c.resolvedName),Array(3).fill('DONG A GLAUCOS'));
const disputed=match.matchTop(actualLike,'2030-12-30',pilot);
assert.deepEqual(disputed.map(c=>[c.resolvedName,c.discharge,c.load]),baseline.map(c=>[c.resolvedName,c.discharge,c.load]));
assert.deepEqual([baseline[2].discharge,baseline[2].load,baseline[2].extra],[1420,2632,true]);
assert.deepEqual([baseline[0].discharge,baseline[0].load,baseline[1].discharge,baseline[1].load],[null,null,null,null]);
// Even a pilot-only uniquely matching berth/date cannot name an empty TOP cell.
assert.equal(match.matchTop(g([cell(2,'',{text:'TBA'})]),'2030-12-30',pilot)[0].resolvedName,'');
const coincidental=[{name:'GLOVIS SUN',raw:'GLOVIS SUN',date:'2031-01-01',pilot:'',berthTime:'22:30',departureDate:'2031-01-01',departure:'23:00',berth:7,confidence:97,etaDate:'2031-01-01',voyageDischarge:1420,voyageLoad:2632}];
assert.equal(match.matchTop(g([cell(2,'',{occluded:true,quantityReadings:readings('1420(D)/2632(L)')})]),'2030-12-30',pilot,coincidental)[0].resolvedName,'');
// Different names cannot be merged solely because adjacent cells have same color.
const two=match.matchTop(g([cell(2,'DONG A GLAUCOS'),cell(3,'GLOVIS SUN')]),'2030-12-30',pilot);
assert.deepEqual(two.map(c=>c.resolvedName),['DONG A GLAUCOS','GLOVIS SUN']);
// TOP lower roster may corroborate a strong wrapped upper fragment. Different
// lower berth is explicitly reported, never substituted for the upper berth.
const lower=[{name:'DONG A GLAUCOS',raw:'Dong A Glaucos-2nd',date:'2030-12-31',pilot:'',berthTime:'22:30',departureDate:'2031-01-02',departure:'22:00',berth:5,confidence:97}];
const recovered=match.matchTop(g([cell(1,'',{nameReadings:readings('Dong A'),quantityUnknown:true}),cell(2,'',{quantityUnknown:true})]),'2030-12-30',[],lower);
assert.deepEqual(recovered.map(c=>[c.resolvedName,c.berth,c.berthTime,c.departure]),[['DONG A GLAUCOS-2ND',7,'22:30',''],['DONG A GLAUCOS-2ND',7,'','']]);
assert.ok(recovered[0].reason.includes('하단 접안 선석 상이'));
const tba=match.matchTop(g([cell(2,'DONG A GLAUCOS',{quantityUnknown:true,quantityReadings:readings('1420(D)/2632(L)'),discharge:1420,load:2632})]),'2030-12-30',[],lower)[0];
assert.equal(tba.discharge,null);assert.equal(tba.load,null);assert.ok(tba.reason.includes('TOP 원문 TBA'));
console.log('TOP OCR wrapped-name recovery, independent pilot comparison, same-color separation, upper/lower conflict and explicit TBA preservation passed');

// Same physical ship, two synthetic printed TOP voyages. First row is a different call;
// never discard the second row or substitute first-voyage berth/time/cargo.
const call1={name:'DONG A GLAUCOS-1ST',raw:'Dong A Glaucos-1st',date:'2030-12-30',departureDate:'2030-12-31',berth:5,berthTime:'09:00',departure:'16:00',pilot:'',confidence:96};
const call2={...call1,name:'DONG A GLAUCOS-2ND',raw:'Dong A Glaucos-2nd',date:'2030-12-31',departureDate:'2031-01-02',berth:7,berthTime:'22:40',departure:'22:10'};
const exact2=match.matchTop(g([cell(3,'DONG A GLAUCOS-2ND',{quantityReadings:readings('1152(D)/2400(L)')})]),'2030-12-30',pilot,[call1,call2])[0];
assert.equal(exact2.resolvedName,'DONG A GLAUCOS-2ND');assert.equal(exact2.lower,call2);
const stored=match.draftShip(exact2,{name:'',id:'test'},1);
assert.equal(stored.etbDate,'2030-12-31');assert.equal(stored.etbTime,'22:40');assert.equal(stored.etdDate,'2031-01-02');assert.equal(stored.etdTime,'22:10');
assert.deepEqual([stored.discharge,stored.load],[1152,2400]);assert.equal(stored.previousDayPlanned,true);
assert.equal(names.displayVoyageName(stored.name),'DONG A GLAUCOS-2nd');
assert.equal(names.normalizeName(stored.name),'DONGAGLAUCOS');assert.ok(!names.sameVoyage(call1.name,call2.name));
assert.equal(names.readVoyage(readings('Dong A Glaucos-2nd'),'DONG A GLAUCOS'),2);
assert.equal(names.readVoyage([{text:'Dong A Glaucos-2nd',confidence:.98,engine:'v6',variant:'sole'}],'DONG A GLAUCOS'),null);
assert.equal(names.readVoyage(readings('Dong A Glaucos-2nd').concat(readings('Dong A Glaucos-1st')),'DONG A GLAUCOS'),null);
const separated=match.groupTopCells(g([cell(2,call1.name),cell(3,call2.name)]));assert.equal(separated.length,2);
const notGuess=match.matchTop(g([cell(3,call2.name)]),'2030-12-30',[],[call1])[0];assert.equal(notGuess.lower,undefined);assert.equal(notGuess.berthTime,'');
const mismatch=match.matchTop(g([cell(3,call2.name)]),'2030-12-30',[],[{...call2,berth:5}])[0];assert.ok(mismatch.reason.includes('하단 TOP 접안 12/31 22:40'));assert.ok(mismatch.reason.includes('이안 1/2 22:10'));assert.equal(mismatch.berthTime,'');assert.equal(mismatch.departure,'22:10');
const unknownOrdinal=match.matchTop(g([cell(3,'DONG A GLAUCOS')]),'2030-12-30',[],[call1,call2])[0];assert.equal(unknownOrdinal.resolvedName,call2.name);assert.equal(unknownOrdinal.lower,call2);
const ambiguous=match.matchTop(g([cell(3,'DONG A GLAUCOS')]),'2030-12-30',[],[{...call1,date:call2.date,departureDate:call2.departureDate,berth:7},call2])[0];assert.equal(ambiguous.lower,undefined);
console.log('Repeated call ordinal, matching ETB/ETD, ambiguity guard, and lower-berth conflict reference tested.');

const inferredOnConflict=match.matchTop(g([cell(3,'DONG A GLAUCOS')]),'2030-12-30',[],[{...call2,berth:5}])[0];assert.equal(inferredOnConflict.resolvedName,call2.name);assert.equal(inferredOnConflict.berthTime,'');assert.equal(inferredOnConflict.departure,'22:10');

// Capture path supplies the lower ETA field separately from ETB and ETD; prove
// dates survive draft creation (no substitution from the official pilot feed).
const ocrEtaRow={name:'GLOVIS SUN-2ND',eta:'',etb:'',etd:'',confidence:94,usable:true,nameReadings:readings('Glovis Sun-2nd'),etaReadings:readings('02/0600'),etbReadings:readings('02/0800(04)'),etdReadings:readings('03/1800')};
const etaRoster=match.lowerVessels([ocrEtaRow],'2031-01-01');assert.equal(etaRoster[0].etaDate,'2031-01-02');assert.equal(etaRoster[0].etaTime,'06:00');
const etaCell=match.matchTop(g([cell(1,'GLOVIS SUN-2ND',{berth:4})]),'2031-01-01',[{date:'2031-01-02',name:'GLOVIS SUN',berth:4,direction:'in',pob:'07:00'}],etaRoster)[0];
const etaDraft=match.draftShip(etaCell,{name:'',id:'eta'},1);assert.equal(etaDraft.etaTime,'06:00');assert.equal(etaDraft.pilot,'07:00');assert.equal(etaDraft.etbTime,'08:00');
const scanner=fs.readFileSync(new URL('../src/port/scanTop.ts',import.meta.url),'utf8');assert.ok(scanner.includes("readField(im,row.eta,'eta')")&&scanner.includes('nameReadings,etaReadings,etbReadings'));

// Short trailing names clipped by the left edge of a screenshot. Distinguish a
// unique tail from ambiguous SPIRIT names; only aligned date/berth can resolve
// a suffix-only candidate from the upper table.
assert.equal(names.selectName(readings('Sun'),[],true),'GLOVIS SUN');
assert.equal(names.selectName(readings('rit'),[],true),'');
assert.equal(names.selectUpperSuffix(readings('rit'),['LEO SPIRIT','GLOVIS SUN']),'LEO SPIRIT');
assert.equal(names.selectUpperSuffix(readings('rit'),['LEO SPIRIT','GLOVIS SPIRIT']),'');
assert.equal(names.selectUpperSuffix(readings('it'),['LEO SPIRIT']),'');
assert.equal(names.selectName(readings('Glaucos-2nd'),[],true),'DONG A GLAUCOS');
assert.equal(names.readVoyage(readings('Glaucos-2nd'),'DONG A GLAUCOS',true),2);
const partialSpirit={name:'LEO SPIRIT',raw:'rit',suffixOnly:true,berth:5,date:'2031-01-03',departureDate:'2031-01-04',berthTime:'22:40',departure:'18:00',pilot:'',confidence:93};
const spirit=g([cell(3,'LEO SPIRIT',{berth:5})]);
assert.equal(match.matchTop(spirit,'2031-01-01',[],[partialSpirit])[0].lower,partialSpirit);
assert.equal(match.matchTop(spirit,'2031-01-01',[],[{...partialSpirit,berth:6}])[0].lower,undefined);
assert.equal(match.matchTop(spirit,'2031-01-01',[],[{...partialSpirit,date:'2031-01-01',departureDate:'2031-01-02'}])[0].lower,undefined);
console.log('Clipped suffix and ordinal recovery with date/berth ambiguity guards.');

const etaOnlyRoster=match.lowerVessels([{...ocrEtaRow,etbReadings:[],etdReadings:[]}],'2031-01-01');
assert.equal(etaOnlyRoster[0].berth,null);
const etaOnlyCell=match.matchTop(g([cell(1,'GLOVIS SUN-2ND',{berth:4})]),'2031-01-01',[],etaOnlyRoster)[0];
const etaOnlyDraft=match.draftShip(etaOnlyCell,{name:'',id:'eta-only'},1);
assert.equal(etaOnlyDraft.etaTime,'06:00');assert.equal(etaOnlyDraft.etaDate,'2031-01-02');assert.equal(etaOnlyDraft.etbTime,'');assert.equal(etaOnlyDraft.etdTime,'');
assert.equal(etaOnlyDraft.berth,4);
const duplicate=match.matchTop(g([cell(1,'GLOVIS SUN-2ND',{berth:4})]),'2031-01-01',[],[...etaOnlyRoster,{...etaOnlyRoster[0],etaTime:'07:00'}])[0];
assert.equal(duplicate.useLowerEta,false);
const far=match.matchTop(g([cell(1,'GLOVIS SUN-2ND',{berth:4})]),'2031-01-01',[],[{...etaOnlyRoster[0],etaDate:'2031-01-07'}])[0];
assert.equal(far.useLowerEta,false);
console.log('ETA-only lower row retained with unique vessel/ordinal and plausible day; ambiguous or distant ETA rejected.');
