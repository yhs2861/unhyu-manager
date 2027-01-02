import assert from 'node:assert/strict';
import fs from 'node:fs';import ts from 'typescript';
const src=fs.readFileSync(new URL('../src/port/topGrid.ts',import.meta.url),'utf8');
const m=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText).toString('base64'));
assert.equal(m.dayOffset('2026-12-30',6),'2027-01-05');
assert.equal(m.validDay('2027-02-30'),false);
assert.equal(m.inferFirstDate([{column:1,text:'THU(31)'},{column:3,text:'SAT(02)'},{column:4,text:'SUN(03)'}],'2026-12-31'),'2026-12-30');
assert.equal(m.inferFirstDate([{column:1,text:'THU(31)'}],'2026-12-31'),'');
assert.equal(m.inferFirstDate([{column:1,text:'THUDS1)'},{column:2,text:'FRHOT)'},{column:4,text:'SUNIO3)'},{column:5,text:'MON/ D4)'}],'2026-12-31'),'2026-12-30');
const raw='GLOVIS SUNRISE\n120(D) / 500(L)';
assert.deepEqual([m.parseTopCell(raw,91,true).discharge,m.parseTopCell(raw,91,true).load],[120,500]);
assert.equal(m.parseTopCell(raw,91,false).discharge,null);
assert.equal(m.parseTopCell(raw,50,true).load,null);
assert.equal(m.parseTopCell('GLOVIS SUNRISE\nTBA',99,true).load,null);
assert.equal(m.parseTopCell('GLOVIS SUNRISE\n999 / 888',99,true).discharge,null);
assert.equal(m.gridGeometry(new Uint8ClampedArray(706*1536*4),706,1536),null);
// Synthetic 7 day grid, 4 berth color bands. No production TOP is stored in the repository.
const w=700,h=800,rgba=new Uint8ClampedArray(w*h*4).fill(255);
for(let k=0;k<=7;k++){const x=Math.round(w*(.059+.1336*k));for(let y=184;y<205;y++){const j=(y*w+x)*4;rgba[j]=rgba[j+1]=rgba[j+2]=220;}}
for(let i=0;i<4;i++){for(let y=205+i*29;y<228+i*29;y++)for(let x=230;x<516;x++){const j=(y*w+x)*4;rgba[j]=230;rgba[j+1]=180;rgba[j+2]=80;}}
const grid=m.gridGeometry(rgba,w,h);assert.ok(grid);assert.equal(grid.columns,7);assert.ok(grid.cells.length>=28);
assert.ok(grid.cells.some(c=>c.column===2&&c.berth===6&&c.occupied));
console.log('TOP 7일 그리드, 날짜 경계, 불확실 수량 차단, 미정 유지 통과');
// Near-identical colored ships separated by the printed vertical rule.
// A continuous divider, not isolated text strokes, splits the work slots.
const sameColor=rgba.slice(),middle=Math.round(w*(.059+.1336*2.5));
for(let y=205+2*29;y<228+2*29;y++){const j=(y*w+middle)*4;sameColor[j]=sameColor[j+1]=sameColor[j+2]=110;}
const twoSlots=m.gridGeometry(sameColor,w,h).cells.filter(c=>c.column===2&&c.berth===6&&c.occupied);
assert.equal(twoSlots.length,2);assert.equal(m.gridGeometry(sameColor,w,h).cells.filter(c=>c.column===2&&c.berth===5&&c.occupied).length,1);
console.log('Continuous same-color divider separates two vessels on one date/berth.');
