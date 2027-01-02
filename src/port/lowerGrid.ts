// Geometry of the separate TOP vessel register. Lower row heights vary with remarks,
// so locate actual spreadsheet dividers rather than relying on OCR word grouping.
import type {Box,TopGrid} from './topGrid';
import type {RGB} from './neuralOcr';
export type LowerCellRow={name:Box;cargo:Box;lastPort:Box;eta:Box;etb:Box;etd:Box;row:Box};
const median=(v:number[])=>{v.sort((a,b)=>a-b);return v[Math.floor(v.length/2)]??0;};
export function lowerGrid(image:RGB,grid:TopGrid):LowerCellRow[]{
 const {data,width,height}=image,clipped=grid.box.x<width*.025,scale=grid.box.w/(clipped?708:665);
 const g=(x:number,y:number)=>{const i=(y*width+x)*4;return (data[i]+data[i+1]+data[i+2])/3;};
 const expected=(clipped?[21,65,116,151,184,233,270].map(x=>grid.box.x+x*scale):[grid.box.x-1,grid.box.x+60*scale,grid.box.x+109*scale,grid.box.x+140*scale,grid.box.x+172*scale,grid.box.x+218*scale,grid.box.x+252*scale]).map(Math.round);
 const top=grid.box.y+grid.box.h, scanStart=Math.max(2,Math.round(top+23*scale)),scanBottom=Math.min(height-3,Math.round(top+grid.box.w*1.4));
 const xs=expected.map(target=>{
  const radius=Math.max(3,Math.round(scale*6));let best=target,score=-Infinity;
  for(let x=Math.max(3,target-radius);x<=Math.min(width-3,target+radius);x++){
   const values:number[]=[];for(let y=scanStart+30;y<Math.min(scanBottom,scanStart+420*scale);y+=2)values.push((g(x-2,y)+g(x+2,y))/2-g(x,y));
   const vs=median(values)-Math.abs(x-target)*.22;if(vs>score){score=vs;best=x;}
  }return best;
 });
 if(xs.some((x,i)=>i>0&&x-xs[i-1]<12))return [];
 const x0=xs[1]+3,x1=Math.min(width-2,Math.round(width*.65)),possible:{y:number;score:number}[]=[];
 for(let y=scanStart;y<scanBottom;y++){
  const vals:number[]=[];for(let x=x0;x<x1;x+=2)vals.push((g(x,y-2)+g(x,y+2))/2-g(x,y));
  const m=median(vals),cov=vals.filter(v=>v>3).length/vals.length;
  if(m>6.5&&cov>.72)possible.push({y,score:m*cov});
 }
 const groups:{y:number;score:number}[][]=[];
 for(const p of possible){const old=groups[groups.length-1];if(old&&p.y-old[old.length-1].y<=2)old.push(p);else groups.push([p]);}
 const ys=groups.map(v=>v.sort((a,b)=>b.score-a.score)[0].y);
 const headerBottom=top+48*scale,first=ys.reduce((best,y,i)=>Math.abs(y-headerBottom)<Math.abs(ys[best]-headerBottom)?i:best,0);
 if(!ys.length||Math.abs(ys[first]-headerBottom)>18*scale)return [];
 const out:LowerCellRow[]=[];
 for(let i=first;i<ys.length-1;i++){
  const a=ys[i],b=ys[i+1];
  if(b-a>100*scale)break;if(b-a<5*scale)continue;
  const y=a+1,h=b-a-2;
  const field=(j:number):Box=>({x:xs[j]+1,y,w:xs[j+1]-xs[j]-2,h});
  out.push({name:field(0),cargo:field(1),lastPort:field(2),eta:field(3),etb:field(4),etd:field(5),row:{x:xs[0]+1,y,w:xs[6]-xs[0]-2,h}});
 }
 return out;
}
