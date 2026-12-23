import {useEffect,useMemo,useRef,useState,PointerEvent as RPE} from 'react';
import {Chart,TableDock,pairRows,useLink,usePhone} from '@/components/es-chart';
import {Seg,Range,Panel,Foot} from '@/components/panel';
import {monthLabel,number,rangeSlice,yoy,Row} from '@/lib/beauty';
import MirrorView from '@/components/mirror-view';
import OriginView from '@/components/origin-view';
import ScopeView from '@/components/scope-view';
import data from '@/data/imports.json';

/* 유럽·미국이 어느 나라 화장품(HS 3304)을 얼마나 수입하나. 자료는 scripts/update_imports.py 가 쓴다.
   금액은 천(현지 통화)으로 저장돼 있고 여기서 달러로 바꾼다 — '환율 고정'은 모든 달을 최신 달 환율로 바꿔 전년비에서 환율 몫을 뺀다. */
type S=Record<string,(number|null)[]>;
type Cat={tot:S;kr:S;rank:(number|null)[];rankQ:Record<string,number|null>;org?:Record<string,S>};
const D=data as unknown as {meta:{months:string[];order:string[];full:string[];latest:Record<string,string>};names:Record<string,string>;fx:S;importers:Record<string,{ko:string;cats:Record<string,Cat>}>};
const ms=D.meta.months,N=ms.length,FIRST=ms.indexOf('201801');
const CATS:Record<string,string>={'전체':'all','기초':'skin','색조':'color'};
const ko=(c:string)=>D.importers[c].ko;
const PAL:Record<string,string>={'한국':'#FFCB05','미국':'#74B0E4','영국':'#ED7D31','EU 27개국(역외)':'#7FC97F','유럽 4개국':'#FFFFFF','프랑스':'#B58BE0','독일':'#D3AC55','이탈리아':'#E8799A','스페인':'#C98F8F','폴란드':'#4FC1C9','네덜란드':'#A9C46C','중국':'#E0605A','캐나다':'#9FB4C7','일본':'#8FA86B','스위스':'#C3CCD4','벨기에':'#A8957C','멕시코':'#7FB3A8','에스토니아':'#9FB4C7','체코':'#A8957C','덴마크':'#9AA7D6','스웨덴':'#7FB3A8','루마니아':'#C3CCD4','리투아니아':'#E0605A','전체':'#FFFFFF'};
const SRC='유로스타트, 영국 국세청, 미국 통계국',BAND:[number,number]=[-50,300];
const SHARE=['US','GB','EU27','EU4','FR','DE','ES','IT','NL','PL'];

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

export default function ImportsView({range,setRange}:{range:string;setRange:(s:string)=>void}){
 const [period,setPeriod]=useState('월'),[catKo,setCat]=useState('전체'),[money,setMoney]=useState('달러'),[who,setWho]=useState('미국'),[kind,setKind]=useState('막대');
 const cat=CATS[catKo],fixed=money==='환율 고정',lag=period==='분기'?4:12,count=(r:Row[])=>rangeSlice(r,range,lag).length;
 const get=(c:string)=>D.importers[c].cats[cat],of=(c:string,f:'tot'|'kr')=>bucket(usd(get(c)[f],fixed),period);
 const name=catKo==='전체'?'화장품':catKo+' 화장품';
 const eu=useMemo(()=>D.meta.order.filter(c=>!['US','GB','EU27','EU4'].includes(c)).map(c=>[c,last12(usd(D.importers[c].cats.all.kr,false))] as [string,number]).sort((a,b)=>b[1]-a[1]).map(e=>e[0]),[]);
 const l1=useLink(period+range,SHARE.filter(c=>c!=='US'&&c!=='EU27').map(ko)),l2=useLink(period+range),l3=useLink(period+range,[...eu.slice(3,8)].map(ko)),l4=useLink(period+range);
 useEffect(()=>{l4.setHidden?.([]);},[who]);

 const shares=useMemo(()=>toRows(Object.fromEntries(SHARE.map(c=>[ko(c),share(of(c,'kr'),of(c,'tot'))])),period),[period,cat,fixed]);
 const big=useMemo(()=>{const s:Record<string,(number|null)[]>=Object.fromEntries(['US','EU27','GB'].map(c=>[ko(c),of(c,'kr')]));const ks=Object.keys(s);const all=s[ks[0]].map((_,i)=>ks.some(k=>s[k][i]==null)?null:ks.reduce((t,k)=>t+s[k][i]!,0));return {rows:toRows(s,period),g:toRows(map({...s,'전체':all},a=>grow(a,period)),period),keys:ks};},[period,cat,fixed]);
 const euro=useMemo(()=>{const s=Object.fromEntries(['GB',...eu.slice(0,8)].map(c=>[ko(c),of(c,'kr')]));return {rows:toRows(s,period),g:toRows(map(s,a=>grow(a,period)),period),keys:Object.keys(s)};},[period,cat,fixed]);
 const code=D.meta.full.find(c=>ko(c)===who)!;
 const org=useMemo(()=>{const o=get(code).org!,s=Object.fromEntries(Object.entries(o).map(([p,v])=>[D.names[p],bucket(usd(v,fixed),period)])),tot=of(code,'tot');return {rows:toRows(s,period),g:toRows(map(s,a=>grow(a,period)),period),sh:toRows(map(s,a=>share(a,tot)),period),keys:Object.keys(s)};},[code,period,cat,fixed]);
 const orgOff=org.keys.slice(4).join('|');useEffect(()=>{l4.setHidden?.(orgOff?orgOff.split('|'):[]);},[orgOff]);
 const [bR,bG]=pairRows(big.rows,big.g,big.keys),[eR,eG]=pairRows(euro.rows,euro.g,euro.keys),[oR,oG]=pairRows(org.rows,org.g,org.keys),oS=pairRows(org.rows,org.sh,org.keys)[1],bAll=[...big.keys,'전체'];
 return <>
 <div className="toolbar"><Seg value={catKo} options={Object.keys(CATS)} onChange={setCat} label="품목"/><Seg value={period} options={['분기','월']} onChange={setPeriod} label="집계"/><Seg value={money} options={['달러','환율 고정']} onChange={setMoney} label="환율"/><Range value={range} set={setRange}/></div>
 <TableDock><div className="charts">
 <Panel title={`유럽·미국이 수입한 ${name} 중 한국산 비중`} unit="%" src={SRC}><Chart rows={shares} keys={SHARE.map(ko)} unit="%" initialCount={count(shares)} link={l1} pal={PAL}/></Panel>
 <ScopeView cat={cat} name={name}/>
 <Panel title={`한국산 ${name} 수입액`} unit="mil USD" src={SRC} controls={<Seg value={kind} options={['막대','선']} onChange={setKind} label="차트 모양"/>}><Chart rows={bR} keys={big.keys} kind={kind} unit="M" initialCount={count(bR)} link={l2} legend={false} legendKeys={bAll} trim={false} pal={PAL}/></Panel>
 <Panel title={`한국산 ${name} 수입액 YoY`} unit="%" src={SRC}><Chart rows={bG} keys={bAll} unit="%" clip={BAND} initialCount={count(bR)} link={l2} trim={false} pal={PAL}/></Panel>
 <Panel title={`유럽 나라별 한국산 ${name} 수입액`} unit="mil USD" src={SRC}><Chart rows={eR} keys={euro.keys} unit="M" initialCount={count(eR)} link={l3} legend={false} trim={false} pal={PAL}/></Panel>
 <Panel title={`유럽 나라별 한국산 ${name} 수입액 YoY`} unit="%" src={SRC}><Chart rows={eG} keys={euro.keys} unit="%" clip={BAND} initialCount={count(eR)} link={l3} trim={false} pal={PAL}/></Panel>
 <Panel title={`${who}: 어느 나라 ${name}을 수입하나`} unit="%" src={SRC} controls={<Seg value={who} options={D.meta.full.map(ko)} onChange={setWho} label="수입하는 나라"/>}><Chart rows={oS} keys={org.keys} unit="%" initialCount={count(oR)} link={l4} legend={false} trim={false} pal={PAL}/></Panel>
 <Panel title={`${who}: 나라별 ${name} 수입액`} unit="mil USD" src={SRC}><Chart rows={oR} keys={org.keys} unit="M" initialCount={count(oR)} link={l4} legend={false} trim={false} pal={PAL}/></Panel>
 <Panel title={`${who}: 나라별 ${name} 수입액 YoY`} unit="%" src={SRC}><Chart rows={oG} keys={org.keys} unit="%" clip={BAND} initialCount={count(oR)} link={l4} trim={false} pal={PAL}/></Panel>
 <Grid cat={cat} name={name} fixed={fixed} order={['US','GB','EU27','EU4',...eu]}/>
 <MirrorView cat={cat} name={name} period={period} range={range}/>
 <OriginView cat={cat} name={name} period={period} range={range}/>
 </div></TableDock>
 <Foot items={[['출처','유로스타트 Comext(EU 27개국) · 영국 국세청 HMRC · 미국 통계국 Census · 환율은 유럽중앙은행 월평균'],['품목','HS 3304. 기초 = 330499(크림·선크림·파운데이션 등), 색조 = 330410 입술 + 330420 눈 + 330491 파우더, 전체에는 손톱(330430)도 들어 있습니다.'],['유럽 묶음','유럽 4개국 = 영국·프랑스·독일·스페인. EU 27개국 = 회원국끼리 거래를 뺀 역외 수입이라 비중·순위도 EU 밖 나라끼리 견준 값입니다. 나라별은 회원국끼리 거래까지 넣은 전체 수입 기준입니다.'],['한국산이 적게 나오는 까닭','유럽 나라별 숫자(영국 포함)에서 EU 회원국을 거쳐 들어온 한국산은 보낸 회원국 것으로 잡힙니다. 그래서 원산지로 세는 유엔·증권사 자료보다 적습니다(독일이 특히 큼). 네덜란드·폴란드처럼 물류 창고가 많은 나라는 다른 나라로 다시 나가는 물량이 섞여 있습니다.'],['빈 달','회원국끼리 거래는 한 달 늦게 발표돼, 덜 모인 달은 전체와 비중을 비워 둡니다.'],['금액 기준',`유럽·영국은 운임·보험료를 넣은 금액, 미국은 뺀 금액입니다. 환율 고정은 모든 달을 ${monthLabel(ms[N-1])} 환율로 바꾼 값입니다.`],['우리 수출','관세청 수출입무역통계(HS 3304, 운임·보험료를 뺀 금액)입니다. 우리 수출과 견주는 차트는 늘 달마다 그 달 환율을 씁니다. 미국·폴란드는 우리 수출보다 한 달쯤 늦게 수입으로 잡히는 흐름이 뚜렷합니다. 우리 수출이 100일 때 차트는 최근 1년 합끼리 나눈 값입니다.'],['프랑스·스페인 세관','두 나라 세관은 다른 EU 나라를 거쳐 와도 만든 나라로 셉니다. "EU 밖에서 바로"는 한국이나 홍콩처럼 EU 밖에서 그 나라로 바로 들어온 한국산(유로스타트)이고, "EU 거쳐 온 것까지"와의 차이가 다른 EU 나라를 거쳐 들어간 한국산입니다. 스페인 25년 10월은 세관 첫 발표의 전체 금액이 유로스타트와 크게 어긋나 비워 둡니다.'],['YoY','-50~300%를 벗어난 값은 끝에 붙여 실제 숫자를 적었습니다.']]}/>
 </>;
}

/* 나라 × 분기(월) 한 장: 비중 · 순위 · 수입액 · 전년비. 날짜 줄을 끌면 기간이 바뀐다(차트와 같은 방식).
   글씨 크기는 칸 너비에 맞춰 줄이고, 두 자리 숫자도 못 들어갈 만큼 좁으면 색만 칠하고 값은 마우스를 올려 본다. */
const ink=(()=>{let c:CanvasRenderingContext2D|null=null;return (s:string)=>{c??=document.createElement('canvas').getContext('2d');if(!c)return s.length*.62;c.font="800 100px '42dot Sans',sans-serif";return c.measureText(s).width/100;};})();
function Grid({cat,name,fixed,order}:{cat:string;name:string;fixed:boolean;order:string[]}){
 const [mode,setMode]=useState('비중'),[per,setPer]=useState('분기'),phone=usePhone(),{win,set}=useLink(per);
 const box=useRef<HTMLDivElement>(null),head=useRef<HTMLTableRowElement>(null),[W,setW]=useState(1000),[sel,setSel]=useState<[number,number]|null>(null),[hov,setHov]=useState<[number,number]|null>(null);
 useEffect(()=>{const e=box.current;if(!e)return;const o=new ResizeObserver(()=>{if(e.clientWidth>200)setW(e.clientWidth);});o.observe(e);return()=>o.disconnect();},[]);
 const {cols,rows}=useMemo(()=>{const from=start(per),cols=labels(per).slice(from);
  const rows=order.map(c=>{const e=D.importers[c].cats[cat],kr=bucket(usd(e.kr,fixed),per);const v=mode==='비중'?share(kr,bucket(usd(e.tot,fixed),per)):mode==='순위'?(per==='분기'?Q.map(([x])=>e.rankQ[x]??null):e.rank):mode==='수입액'?kr:grow(kr,per);return {c,v:v.slice(from)};});return {cols,rows};},[mode,per,cat,fixed,order]);
 const n=cols.length,def=phone?14:per==='분기'?n:36,find=(x:string,d:number)=>{const i=cols.indexOf(x);return i<0?d:i;};
 const lo=win?find(win[0],0):Math.max(0,n-def),hi=win?find(win[1],n-1):n-1,k=hi-lo+1,view=cols.slice(lo,hi+1);
 const fw=phone?84:W<900?96:118,pitch=(W-fw)/k,gap=pitch>16?2:pitch>11?1:0,cw=pitch-gap,fs=Math.min(phone?14:17,(cw-1)/1.32),small=fs<(phone?7.5:8)||(mode==='수입액'||mode==='전년비')&&(cw-1)/1.85<6.4;
 const txt=(v:number|null)=>v==null?'':mode==='수입액'&&v<9.95?v.toFixed(1):number(v),unit=mode==='순위'?'위':mode==='수입액'?' mil USD':'%';
 const heat=(v:number|null)=>{if(v==null)return 0;if(mode==='비중')return Math.min(1,v/35);if(mode==='순위')return Math.max(0,1-(v-1)/9);if(mode==='수입액')return Math.min(1,Math.log10(1+v)/Math.log10(301));return 0;};
 const paint=(v:number|null)=>{const h=heat(v);if(h)return {background:`rgba(255,203,5,${(h*.92).toFixed(2)})`,color:h>.68?'#0b0f14':undefined};if(small&&mode==='전년비'&&v!=null)return {background:v>=0?`rgba(237,125,49,${Math.min(.95,.12+v/170).toFixed(2)})`:`rgba(116,176,228,${Math.min(.95,.15-v/60).toFixed(2)})`};return undefined;};
 /* 날짜: 옆으로 들어가면 눕히고, 아니면 글자째 돌려 세운다. 서로 붙을 만큼 좁으면 1·4·7·10월(더 좁으면 1·7월)만 적는다 */
 const long=Math.max(...view.map(ink)),ds=Math.max(phone?8.5:10.5,Math.min(phone?11:14,cw*.8)),flat=long*ds<cw-4,need=ds*1.2/pitch,every=need<=1?1:need<=3?3:6;
 const mon=(x:string)=>{const m=x.match(/(\d+)월/);return m?+m[1]-1:(+x[0]-1)*3;},shown=(i:number)=>flat||every===1||mon(view[i])%every===0;
 const at=(e:RPE)=>{const r=head.current!.getBoundingClientRect();return Math.max(0,Math.min(k-1,Math.floor((e.clientX-r.left-fw)/((r.width-fw)/k))));};
 const up=()=>{if(!sel)return;const [a,b]=sel;setSel(null);if(b>a)set([view[a],view[b]]);else if(b<a){const s=Math.max(0,lo-k);set([cols[s],cols[s+k-1]]);}};
 const inSel=(i:number)=>!!sel&&sel[0]!==sel[1]&&i>=Math.min(...sel)&&i<=Math.max(...sel);
 return <Panel title={`나라별 한국산 ${name} ${mode==='전년비'?'수입액 전년비':mode}`} unit={mode==='순위'?'위':mode==='수입액'?'mil USD':'%'} src={SRC} controls={<><Seg value={mode} options={['비중','순위','수입액','전년비']} onChange={setMode} label="보는 값"/><Seg value={per} options={['분기','월']} onChange={setPer} label="표 집계"/></>}>
  <div ref={box} className="imp-box" onPointerLeave={()=>setHov(null)}><table className="imp-grid" style={{borderSpacing:`${gap}px ${phone?1:2}px`}} onDoubleClick={()=>set([cols[0],cols[n-1]])}><thead><tr ref={head} style={{height:flat?30:Math.ceil(long*ds)+16}} onPointerDown={e=>{if(e.button)return;e.currentTarget.setPointerCapture(e.pointerId);const i=at(e);setSel([i,i]);}} onPointerMove={e=>{if(sel)setSel([sel[0],at(e)]);}} onPointerUp={up} onPointerCancel={()=>setSel(null)}><th style={{width:fw}}>국가</th>{view.map((x,i)=><th key={x} className={(lo+i===n-1?'last ':'')+(inSel(i)?'sel':'')}>{shown(i)&&<span className={flat?'flat':''} style={{fontSize:ds}}>{x}</span>}</th>)}</tr></thead>
  <tbody>{rows.map((r,j)=><tr key={r.c} className={j===4?'cut':''}><th>{ko(r.c)}</th>{r.v.slice(lo,hi+1).map((v,i)=>{const t=txt(v);return <td key={i} className={mode==='전년비'&&v!=null&&!small?(v>=0?'up':'down'):''} style={{...paint(v),fontSize:small?undefined:Math.min(fs,(cw-1.5)/ink(t||'0'))}} onPointerEnter={small?()=>setHov([j,i]):undefined}>{small?'\u00a0':t}</td>;})}</tr>)}</tbody></table>
  {small&&hov&&rows[hov[0]]?.v[lo+hov[1]]!=null&&<div className="tip" style={hov[1]>k/2?{right:`${(1-(fw+pitch*hov[1])/W)*100+1}%`,top:`${(hov[0]+2)/(rows.length+3)*100}%`}:{left:`${(fw+pitch*(hov[1]+1))/W*100+1}%`,top:`${(hov[0]+2)/(rows.length+3)*100}%`}}>{view[hov[1]]}<div>{ko(rows[hov[0]].c)} {txt(rows[hov[0]].v[lo+hov[1]])}{unit}</div></div>}</div></Panel>;
}
