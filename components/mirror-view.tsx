import {useEffect,useMemo,useRef,useState} from 'react';
import {Chart,Link} from '@/components/es-chart';
import {Seg,Panel} from '@/components/panel';
import {monthLabel,rangeSlice,Row} from '@/lib/beauty';
import imports from '@/data/imports.json';
import exportsData from '@/data/exports-official.json';

/* 우리 수출(관세청) 과 그 나라 수입(유로스타트·HMRC·Census) 을 나라마다 한 차트에 겹친다. 둘 다 HS 3304, 한국산.
   수입은 달마다 그 달 환율로 달러로 바꾼다('환율 고정'과 무관). 수출은 천 달러(scripts/update_exports.py). */
type V=(number|null)[];
const I=imports as any,X=exportsData as unknown as {months:string[];countries:Record<string,Record<string,V>>};
const im:string[]=I.meta.months,ms=X.months.at(-1)!>im.at(-1)!?[...im,...X.months.filter(m=>m>im.at(-1)!)]:im,FIRST=ms.indexOf('201801');
const EU=Object.keys(X.countries).filter(c=>c!=='US'&&c!=='GB');
const ko=(c:string):string=>c==='EU27'?'EU 27개국':I.importers[c].ko;
const got=(c:string,cat:string):V=>{const s=I.importers[c].cats[cat].kr;return ms.map((_,i)=>{let t=0;for(const cur in s){const v=s[cur][i];if(v==null)return null;t+=v*I.fx[cur][i];}return t/1000;});};
const sent=(c:string,cat:string):V=>ms.map(m=>{const i=X.months.indexOf(m);if(i<0)return null;return (c==='EU27'?EU:[c]).reduce((t,k)=>t+(X.countries[k][cat][i]??0),0)/1000;});
const Q=(()=>{const b:Record<string,number[]>={};ms.forEach((m,i)=>(b[`${Math.ceil(+m.slice(4)/3)}Q${m.slice(2,4)}`]??=[]).push(i));return Object.entries(b).filter(([,ix])=>ix.length===3);})();
const add=(a:V,ix:number[])=>ix.some(i=>i<0||a[i]==null)?null:ix.reduce((t,i)=>t+a[i]!,0);
const bucket=(a:V,period:string):V=>period==='분기'?Q.map(([,ix])=>add(a,ix)):a;
/* 수입 ÷ 수출: 한두 달 어긋나는 몫을 지우려고 늘 1년치끼리 나눈다 */
const ratio=(a:V,b:V,period:string):V=>{const ends=period==='분기'?Q.map(([,ix])=>ix[2]):ms.map((_,i)=>i);return ends.map(e=>{const w=Array.from({length:12},(_,j)=>e-j),p=add(a,w),q=add(b,w);return p==null||!q?null:p/q*100;});};
const toRows=(s:Record<string,V>,period:string):Row[]=>{const x=period==='분기'?Q.map(([q])=>q):ms.map(monthLabel);return x.map((l,i)=>({x:l,...Object.fromEntries(Object.keys(s).map(k=>[k,s[k][i]]))})).slice(period==='분기'?FIRST/3:FIRST);};
const useLink=(period:string,off:string[]=[])=>{const [win,setWin]=useState<[string,string]|null>(null),hist=useRef<[string,string][]>([]),[hidden,setHidden]=useState<string[]>(off),[hov,setHov]=useState<string|null>(null);useEffect(()=>{setWin(null);hist.current.length=0;},[period]);return {win,set:setWin,hist:hist.current,hidden,setHidden,hov,setHov} as Link;};
const PAL:Record<string,string>={'우리 수출':'#FFCB05','미국':'#5B9BD5','EU 27개국':'#62B786','영국':'#ED7D31','네덜란드':'#B5C46A','폴란드':'#C77DA0','프랑스':'#B995D2','독일':'#4DC4B9','에스토니아':'#8996A5','스페인':'#D3AC55','체코':'#A8957C','이탈리아':'#E78A87','덴마크':'#9AA7D6'};
const MORE=['NL','PL','FR','DE','EE','ES','CZ','IT','DK'];

function Pair({c,cat,name,period,range,pick}:{c:string;cat:string;name:string;period:string;range:string;pick?:{value:string;set:(s:string)=>void}}){
 const link=useLink(period),who=ko(c),key=`${who} 수입`;
 const rows=useMemo(()=>toRows({'우리 수출':bucket(sent(c,cat),period),[key]:bucket(got(c,cat),period)},period),[c,cat,period]);
 return <Panel title={`${who}: 우리 수출과 ${who} 수입`} unit="mil USD" full controls={pick&&<Seg value={pick.value} options={MORE.map(ko)} onChange={pick.set} label="견줄 나라"/>}><Chart rows={rows} keys={['우리 수출',key]} kind="선" unit="M" labels plotH={230} initialCount={rangeSlice(rows,range,period==='분기'?4:12).length} link={link} pal={{...PAL,[key]:PAL[who]}} table={`${who} ${name}: 우리 수출과 ${who} 수입`}/></Panel>;
}

export default function MirrorView({cat,name,period,range}:{cat:string;name:string;period:string;range:string}){
 const [who,setWho]=useState(ko(MORE[0]));
 const all=['US','EU27','GB',...MORE],link=useLink(period,MORE.filter(c=>c!=='NL'&&c!=='FR').map(ko));
 const rows=useMemo(()=>toRows(Object.fromEntries(all.map(c=>[ko(c),ratio(got(c,cat),sent(c,cat),period)])),period),[cat,period]);
 return <>
 {['US','EU27','GB'].map(c=><Pair key={c} c={c} cat={cat} name={name} period={period} range={range}/>)}
 <Pair c={MORE.find(c=>ko(c)===who)!} cat={cat} name={name} period={period} range={range} pick={{value:who,set:setWho}}/>
 <Panel title="우리 수출이 100일 때 그 나라 수입은" full><Chart rows={rows} keys={all.map(ko)} kind="선" unit="" labels plotH={300} initialCount={rangeSlice(rows,range,period==='분기'?4:12).length} link={link} pal={PAL}/></Panel>
 </>;
}
