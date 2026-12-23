import {useMemo,useState} from 'react';
import {Chart,TableDock,useLink} from '@/components/es-chart';
import {Seg,Range,Panel,Foot} from '@/components/panel';
import {monthLabel,rangeSlice,Row} from '@/lib/beauty';
import data from '@/data/trends.json';

/* 업계 트렌드: 트렌드사무라이에 모아 둔 구글 검색량. 자료는 scripts/update_trends.py 가 매일 읽어 온다.
   K뷰티만 빼고 모든 차트가 한 기준(첫째·둘째 차트 브랜드 중 가장 높았던 주 = 100)이라 차트끼리 숫자를 견줄 수 있다. */
const NAME:Record<string,string>={medicube:'메디큐브',pdrn:'PDRN',anua:'아누아','beauty of joseon':'조선미녀',cosrx:'코스알엑스',skin1004:'스킨1004',
 loreal:'로레알','la roche posay':'라로슈포제',nivea:'니베아',cerave:'세라비',rhode:'로드','estee lauder':'에스티로더',
 laneige:'라네즈','dr althea':'닥터엘시아',biodance:'바이오던스',celimax:'셀리맥스',"d'alba":'달바',tirtir:'티르티르',torriden:'토리든',aestura:'에스트라',mediheal:'메디힐',
 'azelaic acid':'아젤라산',tretinoin:'트레티노인','tranexamic acid':'트라넥삼산','copper peptide':'구리펩타이드',exosome:'엑소좀',kbeauty:'K뷰티'};
const GROUPS:{title:string;names:string[];off?:string[]}[]=[
 {title:'메디큐브 vs K뷰티 구글 검색량',names:['medicube','pdrn','anua','beauty of joseon','cosrx','skin1004']},
 {title:'메디큐브 vs 글로벌 브랜드 구글 검색량',names:['loreal','medicube','la roche posay','nivea','cerave','rhode','estee lauder']},
 {title:'그다음 K뷰티 브랜드 구글 검색량',names:['laneige','dr althea','biodance','celimax',"d'alba",'tirtir','torriden','aestura','mediheal'],off:['torriden','aestura','mediheal']},
 {title:'화장품 성분 구글 검색량',names:['azelaic acid','pdrn','tretinoin','tranexamic acid','copper peptide','exosome']}];
const OWN='kbeauty';
const PAL:Record<string,string>={'메디큐브':'#74B0E4','PDRN':'#ED7D31','아누아':'#4FC1C9','조선미녀':'#B58BE0','코스알엑스':'#A9C46C','스킨1004':'#E8799A',
 '로레알':'#E8799A','라로슈포제':'#FFCB05','니베아':'#7FC97F','세라비':'#FFFFFF','로드':'#9FB4C7','에스티로더':'#D3AC55',
 '라네즈':'#FFCB05','닥터엘시아':'#ED7D31','바이오던스':'#74B0E4','셀리맥스':'#7FC97F','달바':'#B58BE0','티르티르':'#E8799A','토리든':'#4FC1C9','에스트라':'#D3AC55','메디힐':'#9FB4C7',
 '아젤라산':'#74B0E4','트레티노인':'#7FC97F','트라넥삼산':'#B58BE0','구리펩타이드':'#D3AC55','엑소좀':'#E8799A','K뷰티':'#FFCB05'};
const GEO:Record<string,string>={'전세계':'WW','미국':'US'},SRC='구글 트렌드, 트렌드사무라이',U='지수';

const D=data as {weeks:string[];geo:Record<string,Record<string,(number|null)[]>>};
const week=(d:string)=>`${d.slice(2,4)}년 ${+d.slice(5,7)}월 ${+d.slice(8)}일`;
type S=Record<string,(number|null)[]>;
/* 월은 그 달에 시작한 주들의 평균 */
function rowsOf(s:S,keys:string[],period:string):Row[]{
 const row=(x:string,ix:number[]):Row=>({x,...Object.fromEntries(keys.map(k=>{const v=ix.map(i=>s[k][i]).filter((e):e is number=>e!=null);return [NAME[k],v.length?v.reduce((t,e)=>t+e,0)/v.length:null];}))});
 if(period==='주')return D.weeks.map((w,i)=>row(week(w),[i]));
 const b:Record<string,number[]>={};D.weeks.forEach((w,i)=>(b[w.slice(0,4)+w.slice(5,7)]??=[]).push(i));
 return Object.keys(b).sort().map(m=>row(monthLabel(m),b[m]));
}

function Trend({title,s,names,off=[],period,range}:{title:string;s:S;names:string[];off?:string[];period:string;range:string}){
 const keys=names.filter(n=>s[n]),ko=keys.map(k=>NAME[k]),link=useLink(period+range,off.map(k=>NAME[k]));
 const rows=useMemo(()=>rowsOf(s,keys,period),[s,period,keys.join('|')]),month=useMemo(()=>rowsOf(s,keys,'월'),[s,keys.join('|')]);
 const table=useMemo(()=>period==='주'?rangeSlice(month,range,12):undefined,[month,period,range]);
 return <Panel title={title} unit={U} src={SRC}><Chart rows={rows} keys={ko} unit={U} pal={PAL} zero trim={false} link={link} initialCount={rangeSlice(rows,range,period==='주'?52:12).length} tableRows={table}/></Panel>;
}

export default function TrendsView({range,setRange}:{range:string;setRange:(s:string)=>void}){
 const [geo,setGeo]=useState('전세계'),[period,setPeriod]=useState('월'),s=D.geo[GEO[geo]];
 return <><div className="toolbar"><Seg value={geo} options={Object.keys(GEO)} onChange={setGeo} label="지역"/><Seg value={period} options={['월','주']} onChange={setPeriod} label="집계"/><Range value={range} set={setRange}/></div>
 <TableDock><div className="charts">
 {GROUPS.filter(g=>g.names.filter(n=>s[n]).length>1).map(g=><Trend key={geo+g.title} title={`${g.title} (${geo})`} s={s} names={g.names} off={g.off} period={period} range={range}/>)}
 {s[OWN]&&<Trend key={geo+OWN} title={`'K뷰티' 구글 검색량 (${geo})`} s={s} names={[OWN]} period={period} range={range}/>}
 </div></TableDock>
 <Foot items={[['지수',"브랜드·성분 차트는 모두 같은 기준이라 차트가 달라도 숫자끼리 견줄 수 있습니다. 첫째·둘째 차트 브랜드를 통틀어 가장 높았던 주가 100이고, 전세계와 미국은 기준이 따로입니다. 'K뷰티' 차트만 자기 최고가 100이라 따로 봐야 합니다."],['26년 3~7월','서로 상관없는 검색어 수십 개가 구글에서 같이 튄 기간입니다. 100을 정할 때 뺐고, 넘는 값은 100에 붙였습니다.'],['미국','아직 크기를 못 잰 브랜드·성분은 빠져 있고, 재는 대로 나타납니다.']]}/></>;
}
