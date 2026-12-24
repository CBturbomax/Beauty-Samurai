import {useMemo,useState} from 'react';
import {Chart,TableDock,pairRows,useLink} from '@/components/es-chart';
import {Seg,Panel,Foot} from '@/components/panel';
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from '@/components/ui/table';
import {number,pct,monthLabel,yoy,rangeSlice,Row} from '@/lib/beauty';
import medicalData from '@/data/medical.json';

/* 외국인 의료소비: 한국관광데이터랩 진료과목별 결제액(백만원 → 억원). 성형외과·피부과·약국·기타 진료과 누적 막대 + 바로 아래 같은 기간 YoY. */
const med:any=medicalData,YOY_BAND:[number,number]=[-50,300];/* app/page.tsx 와 같은 값 */
const MED_MAIN=['성형외과','피부과','약국'],MED_ETC='기타 진료과',MED_KEYS=[...MED_MAIN,MED_ETC],MED_ALL=[...MED_KEYS,'전체'],MED_SRC='한국관광데이터랩',MED_SUB=['대학/종합병원','치과','안과','한의학과','한약방'];
function medSeries():Record<string,number[]>{const c=med.cats,all=Object.keys(c);const n=med.months.length;const etc=Array.from({length:n},(_,i)=>all.filter(k=>!MED_MAIN.includes(k)).reduce((t,k)=>t+(c[k][i]??0),0));const out:Record<string,number[]>={};MED_MAIN.forEach(k=>out[k]=c[k]);out[MED_ETC]=etc;out['전체']=Array.from({length:n},(_,i)=>all.reduce((t,k)=>t+(c[k][i]??0),0));return out;}
function periodRows(s:Record<string,number[]>,period:string):Row[]{const ks=Object.keys(s),ms:string[]=med.months;
 if(period==='분기'){const b:Record<string,number[]>={};ms.forEach((m,i)=>{(b[`${Math.ceil(Number(m.slice(4))/3)}Q${m.slice(2,4)}`]??=[]).push(i)});return Object.entries(b).filter(([,ix])=>ix.length===3).map(([x,ix])=>({x,...Object.fromEntries(ks.map(k=>[k,ix.reduce((t,i)=>t+(s[k][i]??0),0)/100]))}));}
 return ms.map((m,i)=>({x:monthLabel(m),...Object.fromEntries(ks.map(k=>[k,(s[k][i]??0)/100]))}));}
function medRows(period:string):Row[]{return periodRows(medSeries(),period);}
const yoyRows=(rows:Row[],keys:string[],lag:number)=>rows.map((r,i)=>({x:r.x,...Object.fromEntries(keys.map(k=>[k,i<lag?null:yoy(r[k],rows[i-lag][k])]))})).slice(lag);
/* 나라별: 성형외과·피부과·약국·기타 진료과 + 전체. 최근 12개월 합계로 순위, 상위 6개국 + 기타 국가. */
const NAT_ETC='기타 국가';
function natSeries(name:string):Record<string,number[]>{const v=med.nations[name];const n=med.months.length;return {성형외과:v.성형외과,피부과:v.피부과,약국:v.약국,[MED_ETC]:v.기타,전체:Array.from({length:n},(_,i)=>v.성형외과[i]+v.피부과[i]+v.약국[i]+v.기타[i])};}
function natRank():{name:string;total:number[]}[]{const n=med.months.length;return Object.keys(med.nations??{}).map(name=>({name,total:natSeries(name).전체})).sort((a,b)=>(a.name==='기타'?1:0)-(b.name==='기타'?1:0)||b.total.slice(n-12).reduce((t,v)=>t+v,0)-a.total.slice(n-12).reduce((t,v)=>t+v,0));}

function MedNations({period,range}:{period:string;range:string}){
 const lag=period==='분기'?4:12;const rank=useMemo(()=>natRank(),[]);const named=rank.filter(r=>r.name!=='기타');const top=named.slice(0,6).map(r=>r.name);
 const [kind,setKind]=useState('선');const [who,setWho]=useState(top[0]);
 const l1=useLink(period),l2=useLink(period),l3=useLink(period);
 const [cat,setCat]=useState('피부과');
 const catSrc=cat===MED_ETC?'기타':cat;
 const catTop=useMemo(()=>{const n=med.months.length;return Object.keys(med.nations).filter(k=>k!=='기타').map(k=>[k,med.nations[k][catSrc].slice(n-12).reduce((t:number,v:number)=>t+v,0)] as [string,number]).sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]);},[catSrc]);
 const catKeys=[...catTop,NAT_ETC];
 const catRows=useMemo(()=>{const n=med.months.length;const s:Record<string,number[]>={};catTop.forEach(k=>s[k]=med.nations[k][catSrc]);s[NAT_ETC]=Array.from({length:n},(_,i)=>Object.keys(med.nations).filter(k=>!catTop.includes(k)).reduce((t,k)=>t+med.nations[k][catSrc][i],0));return periodRows(s,period);},[catSrc,period]);
 const catG=useMemo(()=>yoyRows(catRows,catKeys,lag),[catRows]);
 const catShare=useMemo(()=>catRows.map(r=>{const t=catKeys.reduce((a,k)=>a+(r[k]??0),0);return {x:r.x,...Object.fromEntries(catKeys.map(k=>[k,t?r[k]/t*100:null]))};}),[catRows]);
 const natKeys=[...top,NAT_ETC];
 const rows=useMemo(()=>{const s:Record<string,number[]>={};top.forEach(k=>s[k]=natSeries(k).전체);const n=med.months.length;s[NAT_ETC]=Array.from({length:n},(_,i)=>rank.filter(r=>!top.includes(r.name)).reduce((t,r)=>t+r.total[i],0));return periodRows(s,period);},[period]);
 const growth=useMemo(()=>yoyRows(rows,natKeys,lag),[rows]);
 const one=useMemo(()=>periodRows(natSeries(who),period),[who,period]);const oneG=useMemo(()=>yoyRows(one,['전체',...MED_KEYS],lag),[one]);
 const count=rangeSlice(rows,range,lag).length;
 const n=med.months.length,L=n-1,ms:string[]=med.months;const sum12=(a:number[],end:number)=>a.slice(end-11,end+1).reduce((t,v)=>t+v,0);
 const table=rank.map(r=>{const s=natSeries(r.name);const t12=sum12(s.전체,L),p12=sum12(s.전체,L-12);return {name:r.name==='기타'?'기타 국가':r.name,last:s.전체[L]/100,lastY:yoy(s.전체[L],s.전체[L-12]),t12:t12/100,y12:yoy(t12,p12),share:t12/rank.reduce((t,x)=>t+sum12(x.total,L),0)*100,skin:sum12(s.피부과,L)/t12*100,plas:sum12(s.성형외과,L)/t12*100,ph:sum12(s.약국,L)/t12*100};}).filter(r=>r.t12>=1);
 const maxT=Math.max(...table.map(r=>r.t12));
 return <>
 <Panel title={`${cat} 국가별 결제액`} unit="억원" src={MED_SRC} controls={<Seg value={cat} options={MED_KEYS} onChange={setCat} label="진료과목 선택"/>}><Chart rows={catRows} keys={catKeys} kind="막대" unit="억원" initialCount={count} link={l3} legend={false} trim={false} hm={440} h={540}/></Panel>
 <Panel title={`${cat} 국가별 YoY`} unit="%" src={MED_SRC}><Chart rows={pairRows(catRows,catG,catKeys)[1]} keys={catKeys} unit="%" clip={YOY_BAND} initialCount={count} link={l3} legend={false} trim={false}/></Panel>
 <Panel title={`${cat} 국가별 비중`} unit="%" src={MED_SRC}><Chart rows={catShare} keys={catKeys} unit="%" initialCount={count} link={l3} trim={false}/></Panel>
 <Panel title="국가별 결제액" unit="억원" src={MED_SRC} controls={<Seg value={kind} options={['막대','선']} onChange={setKind} label="국가별 차트"/>}><Chart rows={rows} keys={natKeys} kind={kind} unit="억원" initialCount={count} link={l1} legend={false} trim={false}/></Panel>
 <Panel title="국가별 결제액 YoY" unit="%" src={MED_SRC}><Chart rows={pairRows(rows,growth,natKeys)[1]} keys={natKeys} unit="%" clip={YOY_BAND} initialCount={count} link={l1} trim={false}/></Panel>
 <Panel title={`${who} 진료과목별 결제액`} unit="억원" src={MED_SRC} controls={<Seg value={who} options={named.slice(0,8).map(r=>r.name)} onChange={setWho} label="나라 선택"/>}><Chart rows={one} keys={MED_KEYS} kind="막대" unit="억원" initialCount={count} link={l2} legend={false} legendKeys={MED_ALL} trim={false}/></Panel>
 <Panel title={`${who} 진료과목별 YoY`} unit="%" src={MED_SRC}><Chart rows={pairRows(one,oneG,MED_KEYS)[1]} keys={MED_ALL} unit="%" clip={YOY_BAND} initialCount={count} link={l2} trim={false}/></Panel>
 <Panel title="국가별 순위" unit="억원" src={MED_SRC}><div className="table-wrap rank-med" style={{maxHeight:"none"}}><Table><TableHeader><TableRow>{['국가',monthLabel(ms[L]),'YoY','최근 12개월','YoY','비중','피부과','성형외과','약국'].map((h,i)=><TableHead key={i}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{table.map((r,i)=><TableRow key={r.name}><TableCell><span className="rank">{r.name==='기타 국가'?'':i+1}</span><span className="country">{r.name}</span></TableCell><TableCell>{number(r.last)}</TableCell><TableCell className={(r.lastY??0)>=0?'up':'down'}>{pct(r.lastY)}</TableCell><TableCell className="bar-cell">{number(r.t12)}<div className="mini-bar"><span style={{width:`${r.t12/maxT*100}%`}}/></div></TableCell><TableCell className={(r.y12??0)>=0?'up':'down'}>{pct(r.y12)}</TableCell><TableCell>{number(r.share)}%</TableCell><TableCell>{number(r.skin)}%</TableCell><TableCell>{number(r.plas)}%</TableCell><TableCell>{number(r.ph)}%</TableCell></TableRow>)}</TableBody></Table></div></Panel>
 </>;
}
export default function MedicalView(_p:{range:string;setRange:(s:string)=>void}){
 /* 막대 안 숫자를 가로로 다 넣으려고 이 탭은 기본 24개월 */
 const range='24개월';
 const [period,setPeriod]=useState('월');const link=useLink(period);
 const lag=period==='분기'?4:12;
 const rows=useMemo(()=>medRows(period),[period]);
 const growth=useMemo(()=>rows.map((r,i)=>({x:r.x,...Object.fromEntries(['전체',...MED_KEYS].map(k=>[k,i<lag?null:yoy(r[k],rows[i-lag][k])]))})),[rows,lag]);
 const share=useMemo(()=>rows.map(r=>({x:r.x,...Object.fromEntries(MED_KEYS.map(k=>[k,r.전체?r[k]/r.전체*100:null]))})),[rows]);
 const count=rangeSlice(rows,range,lag).length;
 const ms:string[]=med.months,latest=ms[ms.length-1];
 return <><div className="toolbar"><Seg value={period} options={['분기','월']} onChange={setPeriod} label="집계"/></div>
 <TableDock><div className="charts">
 <Panel title="외국인 의료소비 카드 결제액" unit="억원" src={MED_SRC}><Chart rows={rows} keys={MED_KEYS} kind="막대" unit="억원" initialCount={count} link={link} legend={false} legendKeys={MED_ALL} trim={false} h={520} hm={420}/></Panel>
 <Panel title="외국인 의료소비 YoY" unit="%" src={MED_SRC}><Chart rows={growth} keys={MED_ALL} unit="%" clip={YOY_BAND} initialCount={count} link={link} trim={false}/></Panel>
 <Panel title="진료과목별 비중" unit="%" src={MED_SRC}><Chart rows={share} keys={MED_KEYS} unit="%" initialCount={count}/></Panel>
 {med.nations&&<MedNations period={period} range={range}/>}
 </div></TableDock>
 <Foot items={[['출처',<>한국관광데이터랩 의료관광 현황(<a href={med.meta.url} target="_blank" rel="noreferrer">datalab.visitkorea.or.kr</a>). 신한카드가 제공한 비자·마스터카드·JCB·아멕스 해외발급 카드의 국내 결제액입니다. 매일 오전 자동 확인, 최신 {monthLabel(latest)}.</>],['빠진 것','현금·위챗페이·알리페이 등 다른 결제 수단은 빠져 있어 실제 의료소비보다 작습니다.'],['기타 진료과','대학/종합병원·치과·안과·한의학과·한약방'],['YoY','-50~300%를 벗어난 달은 끝에 붙여 실제 숫자를 적었습니다.'],['국가별 순위',`최근 12개월은 ${monthLabel(ms[ms.length-12])} ~ ${monthLabel(latest)}이고, 피부과·성형외과·약국은 그 나라 결제액에서 차지하는 비중입니다.`]]}/></>;
}
