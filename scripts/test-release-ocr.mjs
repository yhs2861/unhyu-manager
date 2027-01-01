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
assert.deepEqual(recovered.map(c=>[c.resolvedName,c.berth,c.berthTime,c.departure]),Array(2).fill(['DONG A GLAUCOS',7,'','']));
assert.ok(recovered[0].reason.includes('하단 접안 선석 상이'));
const tba=match.matchTop(g([cell(2,'DONG A GLAUCOS',{quantityUnknown:true,quantityReadings:readings('1420(D)/2632(L)'),discharge:1420,load:2632})]),'2030-12-30',[],lower)[0];
assert.equal(tba.discharge,null);assert.equal(tba.load,null);assert.ok(tba.reason.includes('TOP 원문 TBA'));
console.log('TOP OCR wrapped-name recovery, independent pilot comparison, same-color separation, upper/lower conflict and explicit TBA preservation passed');
