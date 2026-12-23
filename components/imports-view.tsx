import {useEffect,useMemo,useRef,useState} from 'react';
import {Chart,Link,TableDock} from '@/components/es-chart';
import {Seg,Range,Panel} from '@/components/panel';
import {monthLabel,number,rangeSlice,yoy,Row} from '@/lib/beauty';
import MirrorView from '@/components/mirror-view';
import data from '@/data/imports.json';

/* 유럽·미국이 어느 나라 화장품(HS 3304)을 얼마나 수입하나. 자료는 scripts/update_imports.py 가 쓴다.
   금액은 천(현지 통화)으로 저장돼 있고 여기서 달러로 바꾼다 — '환율 고정'은 모든 달을 최신 달 환율로 바꿔 전년비에서 환율 몫을 뺀다. */
type S=Record<string,(number|null)[]>;
type Cat={tot:S;kr:S;rank:(number|null)[];rankQ:Record<string,number|null>;org?:Record<string,S>};
const D=data as unknown as {meta:{months:string[];order:string[];full:string[];latest:Record<string,string>};names:Record<string,string>;fx:S;importers:Record<string,{ko:string;cats:Record<string,Cat>}>};
const ms=D.meta.months,N=ms.length,FIRST=ms.indexOf('201801');
const CATS:Record<string,string>={'전체':'all','기초':'skin','색조':'color'};
const ko=(c:string)=>D.importers[c].ko;
const PAL:Record<string,string>={'한국':'#FFCB05','미국':'#5B9BD5','영국':'#ED7D31','EU 27개국(역외)':'#62B786','유럽 4개국':'#FFFFFF','프랑스':'#B995D2','독일':'#4DC4B9','이탈리아':'#E78A87','스페인':'#D3AC55','폴란드':'#C77DA0','네덜란드':'#B5C46A','중국':'#E0605A','캐나다':'#9AA7D6','일본':'#8996A5','스위스':'#C3CCD4','벨기에':'#A8957C','멕시코':'#7FB3A8','에스토니아':'#8996A5','체코':'#A8957C','덴마크':'#9AA7D6','스웨덴':'#7FB3A8','루마니아':'#C3CCD4','리투아니아':'#E0605A','전체':'#FFFFFF'};
const SHARE=['US','GB','EU27','EU4','FR','DE','ES','IT','NL','PL'];

const useLink=(period:string,off:string[]=[])=>{const [win,setWin]=useState<[string,string]|null>(null),hist=useRef<[string,string][]>([]),[hidden,setHidden]=useState<string[]>(off),[hov,setHov]=useState<string|null>(null);useEffect(()=>{setWin(null);hist.current.length=0;},[period]);return {win,set:setWin,hist:hist.current,hidden,setHidden,hov,setHov} as Link;};

/* 현지 통화 → 백만 달러 */
const usd=(s:S,fixed:boolean)=>ms.map((_,i)=>{let t=0;for(const c in s){const v=s[c][i];if(v==null)return null;t+=v*(D.fx[c][fixed?N-1:i] as number);}return t/1000;});
const Q=(()=>{const b:Record<string,number[]>={};ms.forEach((m,i)=>(b[`${Math.ceil(+m.slice(4)/3)}Q${m.slice(2,4)}`]??=[]).push(i));return Object.entries(b).filter(([,ix])=>ix.length===3);})();
/* 분기는 세 달이 다 온 것만 */
const bucket=(a:(number|null)[],period:string)=>period==='분기'?Q.map(([,ix])=>ix.some(i=>a[i]==null)?null:ix.reduce((t,i)=>t+a[i]!,0)):a;
const labels=(period:string)=>period==='분기'?Q.map(([x])=>x):ms.map(monthLabel);
const start=(period:string)=>period==='분기'?FIRST/3:FIRST;
const toRows=(s:Record<string,(number|null)[]>,period:string):Row[]=>labels(period).map((x,i)=>({x,...Object.fromEntries(Object.keys(s).map(k=>[k,s[k][i]]))})).slice(start(period));
const grow=(a:(number|null)[],period:string)=>{const lag=period==='분기'?4:12;return a.map((v,i)=>i<lag?null:yoy(v,a[i-lag]));};
const share=(a:(number|null)[],b:(number|null)[])=>a.map((v,i)=>v==null||!b[i]?null:v/b[i]!*100);
const map=(s:Record<string,(number|null)[]>,f:(a:(number|null)[],k:string)=>(number|null)[])=>Object.fromEntries(Object.entries(s).map(([k,a])=>[k,f(a,k)]));
const last12=(a:(number|null)[])=>a.filter(v=>v!=null).slice(-12).reduce<number>((t,v)=>t+v!,0);

function Yoy({title='증가율 (YoY)'}:{title?:string}){return <div className="yoy-head"><h4>{title}<span className="unit">%</span></h4></div>;}

export default function ImportsView({range,setRange}:{range:string;setRange:(s:string)=>void}){
 const [period,setPeriod]=useState('월'),[catKo,setCat]=useState('전체'),[money,setMoney]=useState('달러'),[who,setWho]=useState('미국'),[kind,setKind]=useState('막대');
 const cat=CATS[catKo],fixed=money==='환율 고정',lag=period==='분기'?4:12,count=(r:Row[])=>rangeSlice(r,range,lag).length;
 const get=(c:string)=>D.importers[c].cats[cat],of=(c:string,f:'tot'|'kr')=>bucket(usd(get(c)[f],fixed),period);
 const name=catKo==='전체'?'화장품':catKo+' 화장품';
 const eu=useMemo(()=>D.meta.order.filter(c=>!['US','GB','EU27','EU4'].includes(c)).map(c=>[c,last12(usd(D.importers[c].cats.all.kr,false))] as [string,number]).sort((a,b)=>b[1]-a[1]).map(e=>e[0]),[]);
 const l1=useLink(period,SHARE.slice(4).map(ko)),l2=useLink(period),l3=useLink(period,[...eu.slice(3,8)].map(ko)),l4=useLink(period);
 useEffect(()=>{l4.setHidden?.([]);},[who]);

 const shares=useMemo(()=>toRows(Object.fromEntries(SHARE.map(c=>[ko(c),share(of(c,'kr'),of(c,'tot'))])),period),[period,cat,fixed]);
 const big=useMemo(()=>{const s:Record<string,(number|null)[]>=Object.fromEntries(['US','EU27','GB'].map(c=>[ko(c),of(c,'kr')]));const ks=Object.keys(s);const all=s[ks[0]].map((_,i)=>ks.some(k=>s[k][i]==null)?null:ks.reduce((t,k)=>t+s[k][i]!,0));return {rows:toRows(s,period),g:toRows(map({...s,'전체':all},a=>grow(a,period)),period),keys:ks};},[period,cat,fixed]);
 const euro=useMemo(()=>{const s=Object.fromEntries(['GB',...eu.slice(0,8)].map(c=>[ko(c),of(c,'kr')]));return {rows:toRows(s,period),g:toRows(map(s,a=>grow(a,period)),period),keys:Object.keys(s)};},[period,cat,fixed]);
 const code=D.meta.full.find(c=>ko(c)===who)!;
 const org=useMemo(()=>{const o=get(code).org!,s=Object.fromEntries(Object.entries(o).map(([p,v])=>[D.names[p],bucket(usd(v,fixed),period)])),tot=of(code,'tot');return {rows:toRows(s,period),g:toRows(map(s,a=>grow(a,period)),period),sh:toRows(map(s,a=>share(a,tot)),period),keys:Object.keys(s)};},[code,period,cat,fixed]);
 const orgOff=org.keys.slice(4).join('|');useEffect(()=>{l4.setHidden?.(orgOff?orgOff.split('|'):[]);},[orgOff]);
 return <>
 <div className="section-line"><h2>유럽·미국 화장품 수입</h2></div>
 <div className="toolbar"><Seg value={catKo} options={Object.keys(CATS)} onChange={setCat} label="품목"/><Seg value={period} options={['분기','월']} onChange={setPeriod} label="집계"/><Seg value={money} options={['달러','환율 고정']} onChange={setMoney} label="환율"/><Range value={range} set={setRange}/></div>
 <TableDock><div className="charts">
 <Panel title={`수입 ${name} 중 한국산 비중`} unit="%" full><Chart rows={shares} keys={SHARE.map(ko)} kind="선" unit="%" labels plotH={330} initialCount={count(shares)} link={l1} pal={PAL}/></Panel>
 <Panel title={`한국산 ${name} 수입액`} unit="mil USD" full controls={<Seg value={kind} options={['막대','선']} onChange={setKind} label="차트 모양"/>}><Chart rows={big.rows} keys={big.keys} kind={kind} stack={kind==='막대'} unit="M" initialCount={count(big.rows)} link={l2} legend={false} pal={PAL}/><Yoy/><Chart rows={big.g} keys={[...big.keys,'전체']} kind="선" unit="%" labels plotH={185} clip={[-50,200]} initialCount={count(big.g)} link={l2} pal={PAL} table={`한국산 ${name} 수입액 YoY`}/></Panel>
 <Panel title={`유럽 나라별 한국산 ${name} 수입액`} unit="mil USD" full><Chart rows={euro.rows} keys={euro.keys} kind="선" unit="M" labels initialCount={count(euro.rows)} link={l3} legend={false} pal={PAL}/><Yoy/><Chart rows={euro.g} keys={euro.keys} kind="선" unit="%" labels plotH={185} clip={[-50,200]} initialCount={count(euro.g)} link={l3} pal={PAL} table={`유럽 나라별 한국산 ${name} 수입액 YoY`}/></Panel>
 <Panel title={`${who}: 어느 나라 ${name}을 수입하나`} unit="%" full controls={<Seg value={who} options={D.meta.full.map(ko)} onChange={setWho} label="수입하는 나라"/>}><Chart rows={org.sh} keys={org.keys} kind="선" unit="%" labels plotH={300} initialCount={count(org.sh)} link={l4} legend={false} pal={PAL} table={`${who} 수입 ${name} 원산지별 비중`}/><div className="yoy-head"><h4>수입액<span className="unit">mil USD</span></h4></div><Chart rows={org.rows} keys={org.keys} kind="선" unit="M" labels plotH={230} initialCount={count(org.rows)} link={l4} legend={false} pal={PAL} table={`${who} 수입 ${name} 원산지별 수입액`}/><Yoy/><Chart rows={org.g} keys={org.keys} kind="선" unit="%" labels plotH={185} clip={[-50,200]} initialCount={count(org.g)} link={l4} pal={PAL} table={`${who} 수입 ${name} 원산지별 YoY`}/></Panel>
 <Grid cat={cat} name={name} fixed={fixed} order={['US','GB','EU27','EU4',...eu]}/>
 <MirrorView cat={cat} name={name} period={period} range={range}/>
 </div></TableDock>
 <div className="source">수치 출처: 유로스타트 Comext(EU 27개국) · 영국 국세청 HMRC · 미국 통계국 Census · 환율은 유럽중앙은행 월평균. HS 3304. 기초 = 330499(크림·선크림·파운데이션 등), 색조 = 330410 입술 + 330420 눈 + 330491 파우더, 전체에는 손톱(330430)도 포함.<br/>유럽 4개국 = 영국·프랑스·독일·스페인. EU 27개국 = 회원국끼리 거래를 뺀 역외 수입이라 비중·순위도 EU 밖 나라끼리 견준 값입니다. 나라별은 회원국끼리 거래까지 넣은 전체 수입 기준.<br/>유럽 나라별 숫자(영국 포함)에서 EU 회원국을 거쳐 들어온 한국산은 한국산이 아니라 보낸 회원국 것으로 잡힙니다. 그래서 원산지로 세는 유엔·증권사 자료보다 한국산이 적게 나옵니다(독일이 특히 큼). 네덜란드·폴란드처럼 물류 창고가 많은 나라는 다른 나라로 다시 나가는 물량이 섞여 있습니다.<br/>회원국끼리 거래는 한 달 늦게 발표돼, 덜 모인 달은 전체와 비중을 비워 둡니다. 유럽·영국은 운임·보험료를 넣은 금액, 미국은 뺀 금액입니다. 환율 고정 = 모든 달을 {monthLabel(ms[N-1])} 환율로 환산.<br/>우리 수출은 관세청 수출입무역통계(HS 3304, 운임·보험료를 뺀 금액)이고, 견주는 차트는 늘 달마다 그 달 환율을 씁니다. 미국·폴란드는 우리 수출보다 한 달쯤 늦게 수입으로 잡히는 흐름이 뚜렷합니다. 마지막 차트는 최근 1년 합끼리 나눈 값입니다.</div>
 </>;
}

/* 나라 × 분기(월) 한 장: 비중 · 순위 · 수입액 · 전년비 */
function Grid({cat,name,fixed,order}:{cat:string;name:string;fixed:boolean;order:string[]}){
 const [mode,setMode]=useState('비중'),[per,setPer]=useState('분기');
 const {cols,rows}=useMemo(()=>{const from=per==='분기'?start('분기'):N-36,cols=labels(per).slice(from);
  const rows=order.map(c=>{const e=D.importers[c].cats[cat],kr=bucket(usd(e.kr,fixed),per);const v=mode==='비중'?share(kr,bucket(usd(e.tot,fixed),per)):mode==='순위'?(per==='분기'?Q.map(([x])=>e.rankQ[x]??null):e.rank):mode==='수입액'?kr:grow(kr,per);return {c,v:v.slice(from)};});return {cols,rows};},[mode,per,cat,fixed,order]);
 const txt=(v:number|null)=>v==null?'':mode==='수입액'&&v<9.95?v.toFixed(1):number(v);
 const heat=(v:number|null)=>{if(v==null)return 0;if(mode==='비중')return Math.min(1,v/35);if(mode==='순위')return Math.max(0,1-(v-1)/9);if(mode==='수입액')return Math.min(1,Math.log10(1+v)/Math.log10(301));return 0;};
 return <Panel title={`나라별 한국산 ${name} ${mode==='전년비'?'수입액 전년비':mode}`} unit={mode==='순위'?'위':mode==='수입액'?'mil USD':'%'} full controls={<><Seg value={mode} options={['비중','순위','수입액','전년비']} onChange={setMode} label="보는 값"/><Seg value={per} options={['분기','월']} onChange={setPer} label="표 집계"/></>}>
  <table className="imp-grid"><thead><tr><th>국가</th>{cols.map((x,i)=><th key={x} className={i===cols.length-1?'last':''}><span>{x}</span></th>)}</tr></thead>
  <tbody>{rows.map((r,j)=><tr key={r.c} className={j===4?'cut':''}><th>{ko(r.c)}</th>{r.v.map((v,i)=>{const h=heat(v);return <td key={i} className={mode==='전년비'&&v!=null?(v>=0?'up':'down'):''} style={h?{background:`rgba(255,203,5,${(h*.92).toFixed(2)})`,color:h>.68?'#0b0f14':undefined}:undefined}>{txt(v)}</td>;})}</tr>)}</tbody></table></Panel>;
}
