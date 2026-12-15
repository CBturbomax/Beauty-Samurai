import legacyYoy from '@/data/trade-yoy-legacy.json';
import customsYoy from '@/data/trade-yoy-customs.json'
import customsCountries from '@/data/trade-customs-countries.json';
import tradeData from '@/data/trade.json';
import financialData from '@/data/financials.json';
import callData from '@/data/calls.json';
export const trade:any=tradeData, financials:any=financialData, calls:any=callData;
export type Row={x:string;[key:string]:any};
export const months:string[]=trade.meta.months;
export const regions:string[]=trade.meta.regions;
export const number=(n:number|null|undefined,d=0)=>n==null||!Number.isFinite(n)?'—':(Math.abs(n)<0.5?0:n).toLocaleString('ko-KR',{maximumFractionDigits:0,minimumFractionDigits:0});
export const pct=(n:number|null|undefined,d=0)=>n==null||!Number.isFinite(n)?'—':`${n>=0.5?'+':''}${number(n,d)}%`;
export const monthLabel=(s:string)=>`${s.slice(2,4)}년 ${Number(s.slice(4))}월`;
export const sum=(a:(number|null)[])=>a.reduce<number>((t,v)=>t+(v??0),0);
export const yoy=(v:number|null,p:number|null)=>v==null||p==null||p===0?null:(v/p-1)*100;
export type Series=(number|null)[];
export const completeSum=(a:(number|null|undefined)[]):number|null=>a.some(v=>v==null||!Number.isFinite(v))?null:sum(a as number[]);
export function addSeries(series:Series[]):Series{return months.map((_,i)=>completeSum(series.map(s=>s[i])));}
export function nationalSeries(field='exp'):Series{const fallback=addSeries(trade.countries.map((c:any)=>c[field]));return months.map((_,i)=>trade.national[field]?.[i]??fallback[i]);}
export function latestIndex(series:Series){return series.findLastIndex(v=>v!=null);}
export function completeCountryQuarter(field:string,region='전체'){for(let end=months.length;end>=3;end--){if(Number(months[end-1].slice(4))%3!==0)continue;const cs=trade.countries.filter((c:any)=>region==='전체'||c.region===region);if(cs.length&&cs.every((c:any)=>completeSum(c[field].slice(end-3,end))!=null))return end;}return 0;}

export function regionSeries(field='exp',mode='8권역'){const r:Record<string,Series>={};for(const name of regions){const fallback=addSeries(trade.countries.filter((c:any)=>c.region===name).map((c:any)=>c[field]));r[name]=months.map((_,i)=>trade.regional?.[field]?.[name]?.[i]??fallback[i]);}if(mode==='4권역'){r['기타 지역']=addSeries(regions.slice(4).map(n=>r[n]));for(const n of regions.slice(4))delete r[n];}return r;}
export function rangeSlice<T>(a:T[],range:string,perYear:number){return range==='전체'?a:a.slice(-(range==='24개월'?2:Number(range[0]))*perYear);}
/* Source switches: 2024-10 legacy customs -> Samsung/TRASS, 2026-11 Samsung -> customs ledger. YoY across a switch uses only same-source pairs. */
export const yoyBases:string[]=[trade.meta.regionalBasisStart,customsYoy.basisStart];
/* From the customs switch on, the live trade.json series is itself the customs ledger, so the current month comes straight from it and only the prior-year month comes from the archive: a new month gets its YoY with no archive edit. */
function liveCustoms(group:'regional'|'categories',k:string,i:number):number|null{if(k==='전체')return trade.national.exp?.[i]??null;return (group==='regional'?trade.regional?.exp?.[k]?.[i]:trade.national.cat?.[k]?.[i])??null;}
export function legacyYoySeries(group:'regional'|'categories'):Record<string,Series>{const archives:any[]=[legacyYoy,customsYoy];const keys=Array.from(new Set(archives.flatMap(a=>Object.keys(a[group]??{}))));return Object.fromEntries(keys.map(k=>[k,months.map((m,i)=>{for(const a of archives){const v=a[group]?.[k]?.[a.months.indexOf(m)];if(v!=null)return v;}return m>=customsYoy.basisStart?liveCustoms(group,k,i):null;})]));}
export function toRows(series:Record<string,(number|null)[]>,period='월',range='전체',growth=false,basisStart?:string|string[],comparisonArchive?:Record<string,Series>):Row[]{
 const keys=Object.keys(series);let rows:Row[];
 if(period==='분기'){
  const buckets:Record<string,number[]>={};months.forEach((m,i)=>{const key=`${Math.ceil(Number(m.slice(4))/3)}Q${m.slice(2,4)}`;(buckets[key]??=[]).push(i)});
  rows=Object.entries(buckets).filter(([,idx])=>idx.length===3).map(([x,idx])=>({x,...Object.fromEntries(keys.map(k=>[k,idx.some(i=>series[k][i]==null)?null:sum(idx.map(i=>series[k][i]))/1000]))}));
 }else rows=months.map((m,i)=>({x:monthLabel(m),...Object.fromEntries(keys.map(k=>[k,series[k][i]==null?null:series[k][i]!/1000]))}));
 const lag=period==='분기'?4:12;
 const basisIndexes=(basisStart==null?[]:Array.isArray(basisStart)?basisStart:[basisStart]).map(b=>rows.findIndex(r=>r.x===(period==='분기'?`${Math.ceil(Number(b.slice(4))/3)}Q${b.slice(2,4)}`:monthLabel(b)))).filter(i=>i>=0);
 if(growth){
  // Only bridge the source transition with a complete same-vintage comparison pair.
  const archived=comparisonArchive?new Map(toRows(comparisonArchive,period,'전체',true).map(r=>[r.x,r])):null;
  rows=rows.map((r,i)=>({x:r.x,...Object.fromEntries(keys.map(k=>[k,i<lag?null:basisIndexes.some(b=>i>=b&&i-lag<b)?(archived?.get(r.x)?.[k]??null):yoy(r[k],rows[i-lag][k])]))})).slice(lag);
 }
 while(rows.length&&keys.every(k=>rows.at(-1)![k]==null))rows.pop();
 return rangeSlice(rows,range,lag);
}
export function rolling(a:Series,window:number):Series{return a.map((_,i)=>i<window-1?null:completeSum(a.slice(i-window+1,i+1)));}
export function quarter(date:string){return `${Math.ceil(Number(date.slice(5,7))/3)}Q${date.slice(2,4)}`;}

/* European majors on one source only: trade.json is the customs ledger up to 2024-09 and from 2026-11, the archive holds the customs
   ledger for the Samsung months in between. YoY is then a plain same-source comparison. Top 8 by the latest 12 months, top 5 shown. */
/* A country's export from the customs ledger only: trade.json holds Samsung provisional country values for 2024-10~2026-10,
   so those months come from data/trade-customs-countries.json (null where the ledger file has no such country). Everything else in trade.json is already customs. */
export function customsCountry(code:string):Series{const cc:any=customsCountries;const c=trade.countries.find((c:any)=>c.code===code);const v=cc.countries[code];return months.map((m,i)=>{const j=cc.months.indexOf(m);if(j>=0)return v?.[j]??null;return m<cc.months[0]||m>=customsYoy.basisStart?c?.exp[i]??null:null;});}
/* Customs-only "rest of the region" (region total − the named countries), for YoY across the Samsung months: region totals 2025-10~ come from the customs YoY archive. */
export function customsRest(region:string,codes:string[]):Series{const ar:any=customsYoy;const tops=months.map((_,i)=>completeSum(codes.map(c=>customsCountry(c)[i])));const live=regionSeries('exp')[region]??[];return months.map((m,i)=>{const j=ar.months.indexOf(m);const total=j>=0?ar.regional?.[region]?.[j]??null:m<trade.meta.regionalBasisStart||m>=ar.basisStart?live[i]??null:null;const t=tops[i];return total==null||t==null||total-t<0?null:total-t;});}
const EUROPE=['GB','RU','NL','PL','FR','DE','TR','EE'];
export function europeMajors(){const series:Record<string,Series>={};const sizes:[string,number][]=[];
for(const code of EUROPE){const c=trade.countries.find((c:any)=>c.code===code);if(!c)continue;const s=customsCountry(code);series[c.ko]=s;const end=latestIndex(s)+1;sizes.push([c.ko,completeSum(s.slice(end-12,end))??0]);}
sizes.sort((a,b)=>b[1]-a[1]);
return {series:Object.fromEntries(sizes.map(([k])=>[k,series[k]])),hidden:sizes.slice(5).map(([k])=>k)};
}
