export type Weather = {
 date:string; updatedAt:string; validAt:string; kind:'observation'|'forecast'; station:string;
 temp:number; feels:number|null; wind:number; direction:string; gust:number|null; source?:string; condition?:string;
 forecastIssuedAt?:string; hours:{time:string;validAt?:string;temp:number;rain:number|null;rainText?:string;condition?:string;wind:number;direction?:string;pop?:number|null}[]; alerts:string[];
};
const nonNegative=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const temperature=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=-80&&v<=70;
const isDateTime=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)&&Number.isFinite(Date.parse(v));
const kstDate=(v:string)=>new Date(Date.parse(v)+9*3600000).toISOString().slice(0,10);
export function selectFreshWeather(rows:unknown,date:string,now=Date.now()):Weather|null {
 if(!Array.isArray(rows))return null;
 return rows.filter((v):v is Weather=>{
  if(!v||typeof v!=='object'||v.date!==date||!isDateTime(v.updatedAt)||!isDateTime(v.validAt)||kstDate(v.validAt)!==date)return false;
  if(v.kind!=='observation'&&v.kind!=='forecast')return false;
  const age=now-Date.parse(v.updatedAt);
  const maxAge=v.kind==='observation'?90*60000:6*3600000;
  if(age< -5*60000||age>maxAge||v.kind==='observation'&&(Date.parse(v.validAt)>now+5*60000||now-Date.parse(v.validAt)>maxAge))return false;
  return typeof v.station==='string'&&v.station.trim().length>0&&temperature(v.temp)&&(v.feels===null||temperature(v.feels))&&nonNegative(v.wind)&&typeof v.direction==='string'&&v.direction.trim().length>0&&(v.gust===null||nonNegative(v.gust))&&Array.isArray(v.alerts)&&v.alerts.every((x:unknown)=>typeof x==='string')&&Array.isArray(v.hours)&&v.hours.every((h:any)=>h&&typeof h.time==='string'&&temperature(h.temp)&&(h.rain===null||nonNegative(h.rain))&&nonNegative(h.wind)&&(h.rainText===undefined||typeof h.rainText==='string'&&h.rainText.length<=40));
 }).sort((a,b)=>Number(b.kind==='observation')-Number(a.kind==='observation')||Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]??null;
}

// Return only validated dates, never invent a horizon or pad missing hours.
export function selectForecastDays(rows:unknown,today:string,now=Date.now()):Weather[]{
 if(!Array.isArray(rows))return [];
 const dates=[...new Set(rows.flatMap(r=>r&&typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date>=today?[r.date]:[]))].sort();
 return dates.flatMap(date=>{
  const fresh=selectFreshWeather(rows,date,now);
  if(!fresh)return [];
  const issued=fresh.forecastIssuedAt??fresh.updatedAt;
  const age=now-Date.parse(issued);
  if(!Number.isFinite(age)||age< -300000||age>6*3600000)return [];
  return [{...fresh,hours:fresh.hours.filter(h=>/^([01]\d|2[0-3])시$/.test(h.time)&&(!h.validAt||(isDateTime(h.validAt)&&kstDate(h.validAt)===date))).sort((a,b)=>a.time.localeCompare(b.time))}];
 });
}
export function weatherIcon(condition:string|undefined,date:string,time:string,rain=0):'sun'|'moon'|'weather'|'night-cloud'|'cloud'|'rain'|'snow'|'sleet' {
 if(/비\/눈|빗방울\/눈/.test(condition??''))return 'sleet';
 if(/눈/.test(condition??''))return 'snow';
 if(rain>0||/비|소나기|빗방울/.test(condition??''))return 'rain';
 // Approximate sunrise/sunset from solar elevation at the port, not a fixed clock.
 const stamp=Date.parse(date+'T'+time.slice(0,2)+':00:00+09:00');
 const d=new Date(stamp+9*3600000);
 const day=(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-Date.UTC(d.getUTCFullYear(),0,0))/86400000;
 const gamma=2*Math.PI/365*(day-1+(d.getUTCHours()-12)/24);
 const eq=229.18*(0.000075+0.001868*Math.cos(gamma)-0.032077*Math.sin(gamma)-0.014615*Math.cos(2*gamma)-0.040849*Math.sin(2*gamma));
 const dec=0.006918-0.399912*Math.cos(gamma)+0.070257*Math.sin(gamma)-0.006758*Math.cos(2*gamma)+0.000907*Math.sin(2*gamma)-0.002697*Math.cos(3*gamma)+0.00148*Math.sin(3*gamma);
 const lat=34.91*Math.PI/180;
 const ha=(d.getUTCHours()*60+eq+4*127.67-540-720)/4*Math.PI/180;
 const elevation=Math.asin(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(ha))*180/Math.PI;
 const night=elevation< -0.833;
 if(condition==='맑음')return night?'moon':'sun';
 if(condition==='구름많음')return night?'night-cloud':'weather';
 return 'cloud';
}

// Freshness describes the source timestamp, not the time the phone attempted a fetch.
export function weatherFreshness(rows:unknown,now=Date.now(),failed=false){
 const sourceRows=Array.isArray(rows)?rows.filter(v=>v&&isDateTime(v.updatedAt)&&Date.parse(v.updatedAt)<=now+5*60000&&(v.kind==='observation'||v.kind==='forecast')):[];
 const latest=(kind?:string)=>sourceRows.filter(v=>!kind||v.kind===kind).map(v=>v.updatedAt as string).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]??null;
 const observationAt=latest('observation'),lastUpdatedAt=latest();
 const issue=failed?'unavailable':!lastUpdatedAt?'waiting':!observationAt||now-Date.parse(observationAt)>90*60000?'delayed':'none';
 return {issue,observationAt,lastUpdatedAt} as const;
}
