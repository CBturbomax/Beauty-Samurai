import {useMemo,useState} from 'react';
import {Chart,useLink} from '@/components/es-chart';
import {Seg,Panel} from '@/components/panel';
import {monthLabel,rangeSlice,yoy,Row} from '@/lib/beauty';
import imports from '@/data/imports.json';
import origin from '@/data/imports-origin.json';
import exportsData from '@/data/exports-official.json';

/* 프랑스·스페인 세관은 다른 회원국을 거쳐 와도 만든 나라(원산지)로 센다. 유로스타트는 보낸 회원국으로 센다.
   둘의 차이가 '다른 유럽 나라를 거쳐 들어간 한국산'이다. 자료는 scripts/update_imports_origin.py (천 유로), 달러는 그 달 환율. */
type V=(number|null)[];
const I=imports as any,O=origin as any,X=exportsData as any;
const ms:string[]=O.meta.months.length>I.meta.months.length?O.meta.months:I.meta.months,FIRST=ms.indexOf('201801');
const WHO:Record<string,string>={'프랑스':'FR','스페인':'ES'};
const at=(months:string[],a:V):V=>ms.map(m=>{const i=months.indexOf(m);return i<0?null:a[i]??null;});
const FX=at(I.meta.months,I.fx.eur);
const usd=(a:V):V=>a.map((v,i)=>v==null||FX[i]==null?null:v*FX[i]!/1000);
const Q=(()=>{const b:Record<string,number[]>={};ms.forEach((m,i)=>(b[`${Math.ceil(+m.slice(4)/3)}Q${m.slice(2,4)}`]??=[]).push(i));return Object.entries(b).filter(([,ix])=>ix.length===3);})();
const bucket=(a:V,period:string):V=>period==='분기'?Q.map(([,ix])=>ix.some(i=>a[i]==null)?null:ix.reduce((t,i)=>t+a[i]!,0)):a;
const toRows=(s:Record<string,V>,period:string):Row[]=>(period==='분기'?Q.map(([q])=>q):ms.map(monthLabel)).map((x,i)=>({x,...Object.fromEntries(Object.keys(s).map(k=>[k,s[k][i]]))})).slice(period==='분기'?FIRST/3:FIRST);
const SENT='우리 수출',DIRECT='EU 밖에서 바로',ALL='EU 거쳐 온 것까지';
const PAL:Record<string,string>={[SENT]:'#FFCB05',[DIRECT]:'#74B0E4',[ALL]:'#ED7D31'};

export default function OriginView({cat,name,period,range}:{cat:string;name:string;period:string;range:string}){
 const [who,setWho]=useState('프랑스'),c=WHO[who],lag=period==='분기'?4:12;
 const link=useLink(period+range),l2=useLink(period+range);
 const d=useMemo(()=>{
  const eu=I.importers[c].cats[cat],or=O.importers[c].cats[cat],ea=(a:V)=>bucket(usd(at(I.meta.months,a)),period),oa=(a:V)=>bucket(usd(at(O.meta.months,a)),period);
  const s:Record<string,V>={[SENT]:bucket(at(X.months,X.countries[c][cat].map((v:number|null)=>v==null?null:v/1000)),period),[DIRECT]:ea(eu.kr.eur),[ALL]:oa(or.kr)};
  const grow=(a:V):V=>a.map((v,i)=>i<lag?null:yoy(v,a[i-lag])),div=(a:V,b:V):V=>a.map((v,i)=>v==null||!b[i]?null:v/b[i]!*100);
  return {rows:toRows(s,period),g:toRows(Object.fromEntries(Object.entries(s).map(([k,a])=>[k,grow(a)])),period),sh:toRows({[DIRECT]:div(s[DIRECT],ea(eu.tot.eur)),[ALL]:div(s[ALL],oa(or.tot))},period)};
 },[c,cat,period]);
 const n=rangeSlice(d.rows,range,lag).length,keys=[SENT,DIRECT,ALL],src=`관세청, 유로스타트, ${who} 세관`;
 return <>
 <Panel title={`${who}에 들어간 한국산 ${name}`} unit="mil USD" src={src} controls={<Seg value={who} options={Object.keys(WHO)} onChange={setWho} label="원산지로 보는 나라"/>}><Chart rows={d.rows} keys={keys} unit="M" initialCount={n} link={link} legend={false} trim={false} pal={PAL}/></Panel>
 <Panel title={`${who}에 들어간 한국산 ${name} YoY`} unit="%" src={src}><Chart rows={d.g} keys={keys} unit="%" clip={[-50,300]} initialCount={n} link={link} trim={false} pal={PAL}/></Panel>
 <Panel title={`${who}가 수입한 ${name} 중 한국산 비중`.replace('스페인가','스페인이')} unit="%" src={`유로스타트, ${who} 세관`}><Chart rows={d.sh} keys={[DIRECT,ALL]} unit="%" initialCount={n} link={l2} trim={false} pal={PAL}/></Panel>
 </>;
}
