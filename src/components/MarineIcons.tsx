export type Name = 'home'|'input'|'calendar'|'statistics'|'settings'|'ship'|'weather'|'check'|'chevron'|'back'|'wind'|'rain'|'cloud'|'map'|'anchor'|'car'|'sun'|'moon'|'night-cloud'|'snow'|'sleet'|'clock'|'leaf'|'gift'|'database'|'info'|'calculator'|'alert'|'minus'|'list'|'health';
export function MarineIcon({name}:{name:Name}) {
 const common={viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,'aria-hidden':true as const};
 return <svg {...common}>
  {name==='home'?<><path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></>:
  name==='input'?<><path d="M4 20l1-5L16 4a2.5 2.5 0 0 1 4 4L9 19zM14 6l4 4M4 20l5-1"/></>:
  name==='calendar'?<><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 11h18M8 15h2m4 0h2m-8 3h2"/></>:
  name==='statistics'?<><path d="M4 21h17M6 18v-5m5 5V8m5 10V4m5 14V10"/></>:
  name==='settings'?<><path d="m10 3-.6 2.4-2 .9-2.2-1.2-2.1 3.6 1.7 1.7v2.3l-1.7 1.7 2.1 3.6 2.2-1.2 2 .9L10 21h4l.6-2.4 2-.9 2.2 1.2 2.1-3.6-1.7-1.7v-2.3l1.7-1.7-2.1-3.6-2.2 1.2-2-.9L14 3z"/><circle cx="12" cy="12" r="3"/></>:
  name==='ship'?<><path d="M3 13h18l-3.4 5.4H6z" fill="#166297" stroke="#166297"/><path d="M5 5h13v8H5z" fill="#d3eaff" stroke="#166297"/><path d="M5 10h13M13 5V3h3v2M7 7.5h2m2 0h2m2 0h1" stroke="#166297"/><path d="M2 21q2-2 4 0t4 0 4 0 4 0 4 0" stroke="#57a5c9"/></>:
  name==='weather'?<><circle cx="15.7" cy="7.4" r="3.4" fill="#ffc84b" stroke="#e1a226"/><path d="M15.7 1v1.4m6 5h-1.4M20 3.1l-1 1M11.5 3.1l1 1" stroke="#e1a226"/><path d="M6 19a4 4 0 1 1 .9-7.9 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 18 19z" fill="#e2f2ff" stroke="#3988bd"/></>:
  name==='cloud'?<path d="M6 19a4 4 0 1 1 .9-7.9 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 18 19z" fill="#e2f2ff" stroke="#3988bd"/>:
  name==='rain'?<><path d="M6 16a3.5 3.5 0 1 1 .7-6.9 5 5 0 0 1 9.7 1A3 3 0 0 1 18 16z" fill="#e2f2ff" stroke="#3988bd"/><path d="m8 19-1 2m5-2-1 2m5-2-1 2" stroke="#3988bd"/></>:
  name==='wind'?<path d="M3 8h12a3 3 0 1 0-3-3M3 12h16a2.5 2.5 0 1 1-2.5 2.5M3 16h7a3 3 0 1 1-3 3"/>:
  name==='anchor'?<><circle cx="12" cy="5" r="2.5"/><path d="M12 7.5V21M8 11h8M3 14v3c2 3 5 4 9 4s7-1 9-4v-3M3 14l4 1m14-1-4 1"/></>:
  name==='car'?<><path d="M4 16v-4l2.5-6h11l2.5 6v4M4 16h16v3h-3v-3M7 16v3H4v-3M4 12h16"/><path d="M7 14h2m6 0h2"/></>:
  name==='sun'?<><circle cx="12" cy="12" r="4.5" fill="#ffce62" stroke="#e4a01e"/><path stroke="#e4a01e" d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></>:
  name==='moon'?<path fill="#dbe9fc" stroke="#54779e" d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>:
  name==='night-cloud'?<><path d="M21 11A7 7 0 0 1 14 2a6 6 0 1 0 7 9Z" fill="#dbe9fc" stroke="#54779e"/><path d="M6 20a4 4 0 1 1 .9-7.9 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 18 20z" fill="#e2f2ff" stroke="#3988bd"/></>:
  name==='snow'||name==='sleet'?<><path d="M6 15a3.5 3.5 0 1 1 .7-6.9 5 5 0 0 1 9.7 1A3 3 0 0 1 18 15z" fill="#e2f2ff" stroke="#3988bd"/><path d="M7 18v4m-2-2h4m5-2v4m-2-2h4" stroke="#3988bd"/>{name==='sleet'&&<path d="m19 18-1 3" stroke="#3988bd"/>}</>:
  name==='clock'?<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></>:
  name==='leaf'?<><path d="M4 20 18 6M5 15C2 4 15 2 21 3c1 7-2 19-13 16"/></>:
  name==='gift'?<><rect x="4" y="9" width="16" height="4" rx="1"/><path d="M6 13v8h12v-8M12 9v12M12 9C6 10 4 4 7 4s5 5 5 5Zm0 0c6 1 8-5 5-5s-5 5-5 5Z"/></>:
  name==='database'?<><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></>:
  name==='info'?<><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>:
  name==='health'?<><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7v10M7 12h10"/></>:
  name==='calculator'?<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h1m3 0h1m3 0h.01M8 15h1m3 0h1m3 0h.01M8 18h1m3 0h1m3 0h.01"/></>:
  name==='alert'?<><path d="m12 3 10 18H2Z"/><path d="M12 9v5m0 3h.01"/></>:
  name==='minus'?<path d="M7 12h10"/>:
  name==='list'?<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/></>:
  name==='check'?<path d="m5 12 4 4L19 6"/>:
  name==='chevron'?<path d="m9 5 7 7-7 7"/>:
  name==='back'?<path d="m14 5-7 7 7 7M7 12h14"/>:
  <><path d="M12 22s7-7.7 7-13a7 7 0 1 0-14 0c0 5.3 7 13 7 13Z"/><circle cx="12" cy="9" r="2.5"/></>}
 </svg>;
}
export function HarborScene(){
 return <img className="harbor-scene harbor-sticker" alt="" aria-hidden="true"
  src={`${import.meta.env.BASE_URL}branding/harbor-sticker-v2.webp`} width="720" height="343" />;
}
export function Waves(){return <svg className="balance-waves" viewBox="0 0 360 30" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12Q45-3 90 16t90 1 90-2 90-4v30H0z" fill="#cce5f3"/><path d="M0 21q45-12 90 1t90-2 90 2 90-5v18H0z" fill="#8fbfdd"/><g fill="#5f96bc"><path d="M311 22h25l-2 4h-21zM318 8h10l2 14h-14zM316 7l7-5 7 5z"/><path d="M321 10h4v4h-4z" fill="#e9f6ff"/></g></svg>}

export function MarineGlyph({symbol}:{symbol?:string}){const icons:Record<string,Name>={'—':'minus','☀️':'sun','🌙':'moon','⏱️':'clock','🚗':'car','⏰':'clock','⚓':'anchor','🌿':'leaf','📘':'calendar','💜':'gift','🎂':'gift','🩺':'health','🕒':'clock','🧮':'calculator','📝':'input','⚠️':'alert','📆':'calendar','🏖️':'leaf','🧾':'list','⚙️':'settings','🧭':'anchor','💾':'database','ℹ️':'info','🗓️':'calendar'};return <MarineIcon name={icons[symbol??'']??'info'}/>;}
