import { HarborScene } from './MarineIcons';
export default function HarborHeader({title, subtitle}:{title:string; subtitle:string}){
 return <header className="harbor-header subpage-header">
   <div className="harbor-heading"><p>GWANGYANG PORT</p><h1>{title}</h1><span className="subpage-subtitle">{subtitle}</span></div>
   <HarborScene/>
 </header>;
}
