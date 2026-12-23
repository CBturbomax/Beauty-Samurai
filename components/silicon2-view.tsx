import {useEffect,useMemo,useState} from 'react';
import {Chart,pairRows,useLink} from '@/components/es-chart';
import {Panel} from '@/components/panel';
import {monthLabel,rangeSlice,Row,yoy} from '@/lib/beauty';
import exp from '@/data/silicon2.json';
import sales from '@/data/silicon2-sales.json';

/* 실리콘투: 폴란드행 화장품 수출(관세청, scripts/update_silicon2.py 가 매일 확인)과 공시한 지역별 매출(손으로 넣음).
   미국행 해상 화물은 숫자를 이 저장소에 두지 않는다. 켠 브라우저에서만 트렌드사무라이 서버에서 바로 읽어 그린다. */
type V=(number|null)[];
const X=exp as {months:string[];pl:{skin:number[];color:number[]};krw:V},S=sales as {quarters:string[];regions:Record<string,V>;toPoland:V};
const all=X.months.map((_,i)=>X.pl.skin[i]+X.pl.color[i]);
const bars:Row[]=X.months.map((m,i)=>({x:monthLabel(m),'기초':X.pl.skin[i]/1000,'색조':X.pl.color[i]/1000}));
const grow:Row[]=X.months.map((m,i)=>({x:monthLabel(m),'전체':i<12?null:yoy(all[i],all[i-12])}));
/* 분기 억 원: 달마다 그 달 환율로 바꿔 더한다. 세 달이 다 찬 분기만 */
const won=(q:string)=>{const y=q.slice(2),n=+q[0],ix=[n*3-2,n*3-1,n*3].map(m=>X.months.indexOf(`20${y}${String(m).padStart(2,'0')}`));return ix.some(i=>i<0||X.krw[i]==null)?null:ix.reduce((t,i)=>t+all[i]*X.krw[i]!/1e5,0);};
const eok=(v:number|null|undefined)=>v==null?null:v/100;
const last=X.months.at(-1)!,lastQ=`${Math.ceil(+last.slice(4)/3)}Q${last.slice(2,4)}`;
const at=S.quarters.indexOf('1Q24'),qs=[...S.quarters.slice(at),...(won(lastQ)!=null&&!S.quarters.includes(lastQ)?[lastQ]:[])];
const K=['폴란드행 수출','본사→폴란드 매출','유럽연합 매출'];
const flow:Row[]=qs.map(q=>{const i=S.quarters.indexOf(q);return {x:q,[K[0]]:won(q),[K[1]]:eok(S.toPoland[i]),[K[2]]:eok(S.regions['유럽연합'][i])};});
const R=Object.keys(S.regions),region:Row[]=S.quarters.map((q,i)=>({x:q,...Object.fromEntries(R.map(k=>[k,eok(S.regions[k][i])]))}));
const PAL:Record<string,string>={[K[0]]:'#FFCB05',[K[1]]:'#ED7D31',[K[2]]:'#7FC97F','전체':'#FFFFFF','미국':'#74B0E4','유럽연합':'#7FC97F','영국':'#B58BE0','UAE':'#D3AC55','한국':'#FFCB05','인도네시아':'#C98F8F','말레이시아':'#4FC1C9','러시아':'#ED7D31','캐나다':'#9FB4C7','멕시코':'#A9C46C'};
const OFF=['전체','한국','인도네시아','말레이시아','러시아','캐나다','멕시코'];

const SHIP='https://trend-samurai-production.up.railway.app/api/other/ship_silicon2',KEY='silicon2-ship';
export function useShip():[boolean,(v:boolean)=>void]{const [on,set]=useState(()=>{try{return localStorage.getItem(KEY)==='1';}catch{return false;}});return [on,v=>{try{v?localStorage.setItem(KEY,'1'):localStorage.removeItem(KEY);}catch{}set(v);}];}
function Ship({range}:{range:string}){
 const [rows,setRows]=useState<Row[]|null>(null),[bad,setBad]=useState(false),link=useLink(range);
 useEffect(()=>{let on=true;fetch(SHIP).then(r=>{if(!r.ok)throw 0;return r.json();}).then((d:{m:Record<string,number[]>})=>{const ms=Object.keys(d.m).sort(),out:Row[]=[];if(!ms.length)throw 0;
   for(let [y,m]=ms[0].split('-').map(Number);;){const k=`${y}-${String(m).padStart(2,'0')}`;out.push({x:monthLabel(k.replace('-','')),'무게':d.m[k]?.[2]??0});if(k===ms.at(-1))break;if(++m>12){m=1;y++;}}
   if(on)setRows(out);}).catch(()=>on&&setBad(true));return()=>{on=false;};},[]);
 return <Panel title="실리콘투가 미국으로 보낸 해상 화물" unit="톤" src="임포트예티, 트렌드사무라이">{rows?<Chart rows={rows} keys={['무게']} kind="막대" unit="톤" link={link} initialCount={rangeSlice(rows,range,12).length}/>:<div className="empty">{bad?'지금 화물 자료를 읽지 못했습니다. 잠시 뒤 다시 열어 주세요.':'불러오는 중…'}</div>}</Panel>;
}

export default function Silicon2View({range,ship}:{range:string;ship:boolean}){
 const a=useLink(range),b=useLink(range),c=useLink(range,OFF),n=(r:Row[],per:number)=>rangeSlice(r,range,per).length;
 const [m,y]=useMemo(()=>pairRows(bars,grow,['기초','색조']),[]);
 return <>
 <Panel title="폴란드로 나간 화장품 수출 (실리콘투 유럽 물량 어림)" unit="mil USD" src="관세청"><Chart rows={m} keys={['기초','색조']} kind="막대" stack unit="M" link={a} initialCount={n(m,12)}/></Panel>
 <Panel title="폴란드로 나간 화장품 수출 전년비" unit="%" src="관세청"><Chart rows={y} keys={['전체']} legendKeys={['기초','색조']} legend={false} unit="%" clip={[-50,300]} trim={false} pal={{'전체':'#FFCB05'}} link={a} initialCount={n(y,12)}/></Panel>
 <Panel title="폴란드행 수출과 실리콘투 유럽 매출" unit="억 원" src="관세청, 실리콘투 공시"><Chart rows={flow} keys={K} unit="억 원" pal={PAL} zero link={b} initialCount={n(flow,4)}/></Panel>
 <Panel title="실리콘투 지역별 매출" unit="억 원" src="실리콘투 공시"><Chart rows={region} keys={R} unit="억 원" pal={PAL} zero trim={false} link={c} initialCount={n(region,4)}/></Panel>
 {ship&&<Ship range={range}/>}
 </>;
}
