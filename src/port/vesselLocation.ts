import {normalizeName} from './nameEvidence';
// Public IMO identifiers cross-checked against named vehicle-carrier public profiles, 2027-01-01.
// No live AIS data are stored, scraped, or automatically transmitted. Opens external provider only on click.
const publicIds:Readonly<Record<string,string>>={
 GRANDEAGLE:'9267663',GLOVISSUNRISE:'9702405',DONGAGLAUCOS:'9441867',VIOLETRAY:'9395630',GLOVISSPLENDOR:'9702431',GLOVISCHORUS:'9158604',LEOSPIRIT:'9620695',GLOVISCONDOR:'9414876',GLOVISLINK:'1044364',RCCAMSTERDAM:'9660798',RCCANTWERP:'9441623',GLOVISSUN:'9749568',TRIUMPHACE:'9209506',GLOVISCENTURY:'9590589',RCCCOMPASS:'9441611',ARGUSRAY:'9970636',GLOVISSUCCESS:'9964285',MODERNLINK:'9188829',GRANDMERCURY:'9247584',GLOVISCORONA:'9122930',GLOVISSAFETY:'9798399',GLOVISSELENE:'9964170',GLOVISNOBLE:'1044352',PARANA:'9427964',RCCEUROPE:'9391593',MVRCCEUROPE:'9391593',MORNINGLAURA:'9445992',GLOVISSPIRIT:'9674165',LAPISARROW:'9361809',RCCCLASSIC:'9441609',HORIZONRAY:'9441520',GLOVISSOLOMON:'9445409',JIUYANGBLOSSOM:'9318474',SIEMDARWIN:'9713882',GLOVISCHALLENGE:'9590591',LIBERTYKING:'9203291',GLOVISSUMMIT:'9702417'
};
const alternative:Readonly<Record<string,string>>={
 '1044364':'https://maritimeoptima.com/public/vessels/pages/imo%3A1044364/mmsi%3A538013075/GLOVIS_LINK.html',
 '1044352':'https://maritimeoptima.com/public/vessels/pages/imo%3A1044352/mmsi%3A248530000/GLOVIS_NOBLE.html',
 '9964170':'https://maritimeoptima.com/public/vessels/pages/imo%3A9964170/mmsi%3A636024447/GLOVIS_SELENE.html'
};
export function validIMO(imo:string){return /^\d{7}$/.test(imo)&&Array.from(imo.slice(0,6)).reduce((n,d,i)=>n+Number(d)*(7-i),0)%10===Number(imo[6]);}
export function vesselLocation(name:string,manualIMO=''){
 const matched=publicIds[normalizeName(name)],imo=matched&&validIMO(matched)?matched:validIMO(manualIMO.trim())?manualIMO.trim():'';
 if(!imo)return {imo:'',url:'https://www.vesselfinder.com/vessels',verified:false,alternative:undefined};
 return {imo,url:'https://www.vesselfinder.com/?imo='+imo,verified:!!matched,alternative:alternative[imo]};
}
