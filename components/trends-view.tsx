import {useMemo,useState} from 'react';
import {Chart,TableDock,useLink} from '@/components/es-chart';
import {Seg,Range,Panel,Foot} from '@/components/panel';
import {monthLabel,rangeSlice,Row} from '@/lib/beauty';
import Silicon2View,{useShip} from '@/components/silicon2-view';
import data from '@/data/trends.json';

/* 업계 트렌드: 트렌드사무라이에 모아 둔 구글 검색량. 자료는 scripts/update_trends.py 가 매일 읽어 온다.
   K뷰티만 빼고 모든 차트가 한 기준(첫째·둘째 차트 브랜드 중 가장 높았던 주 = 100)이라 차트끼리 숫자를 견줄 수 있다. */
const NAME:Record<string,string>={medicube:'메디큐브',pdrn:'PDRN',anua:'아누아','beauty of joseon':'조선미녀',cosrx:'코스알엑스',skin1004:'스킨1004',
 loreal:'로레알','la roche posay':'라로슈포제',nivea:'니베아',cerave:'세라비',rhode:'로드','estee lauder':'에스티로더',
 laneige:'라네즈','dr althea':'닥터엘시아',biodance:'바이오던스',celimax:'셀리맥스',"d'alba":'달바',tirtir:'티르티르',torriden:'토리든',aestura:'에스트라',mediheal:'메디힐',
 'azelaic acid':'아젤라산',tretinoin:'트레티노인','tranexamic acid':'트라넥삼산','copper peptide':'구리펩타이드',exosome:'엑소좀',glutathione:'글루타치온',polynucleotide:'폴리뉴클레오타이드',retinol:'레티놀',niacinamide:'나이아신아마이드','hyaluronic acid':'히알루론산',ceramide:'세라마이드','centella asiatica':'병풀',ectoin:'엑토인','snail mucin':'달팽이 점액',spicule:'스피큘','collagen mask':'콜라겐 마스크',collagen:'콜라겐',kbeauty:'K뷰티'};
const GROUPS:{title:string;names:string[];off?:string[]}[]=[
 {title:'메디큐브 vs K뷰티 구글 검색량',names:['medicube','pdrn','anua','beauty of joseon','cosrx','skin1004']},
 {title:'메디큐브 vs 글로벌 브랜드 구글 검색량',names:['loreal','medicube','la roche posay','nivea','cerave','rhode','estee lauder']},
 {title:'그다음 K뷰티 브랜드 구글 검색량',names:['laneige','dr althea','biodance','celimax',"d'alba",'tirtir','torriden','aestura','mediheal'],off:['torriden','aestura','mediheal']},
 {title:'화장품 성분 구글 검색량',names:['retinol','azelaic acid','pdrn','tranexamic acid','glutathione','copper peptide','exosome','tretinoin','hyaluronic acid','niacinamide','ceramide','centella asiatica','snail mucin','polynucleotide','ectoin','spicule','collagen mask'],
  off:['tretinoin','hyaluronic acid','niacinamide','ceramide','centella asiatica','snail mucin','polynucleotide','ectoin','spicule','collagen mask']}];
const BIG='collagen';
const OWN='kbeauty';
const PAL:Record<string,string>={'메디큐브':'#74B0E4','PDRN':'#ED7D31','아누아':'#4FC1C9','조선미녀':'#B58BE0','코스알엑스':'#A9C46C','스킨1004':'#E8799A',
 '로레알':'#E8799A','라로슈포제':'#FFCB05','니베아':'#7FC97F','세라비':'#FFFFFF','로드':'#9FB4C7','에스티로더':'#D3AC55',
 '라네즈':'#FFCB05','닥터엘시아':'#ED7D31','바이오던스':'#74B0E4','셀리맥스':'#7FC97F','달바':'#B58BE0','티르티르':'#E8799A','토리든':'#4FC1C9','에스트라':'#D3AC55','메디힐':'#9FB4C7',
 '아젤라산':'#74B0E4','트레티노인':'#7FC97F','트라넥삼산':'#B58BE0','구리펩타이드':'#D3AC55','엑소좀':'#E8799A','레티놀':'#FFCB05','글루타치온':'#4FC1C9','히알루론산':'#A9C46C','나이아신아마이드':'#FFFFFF','세라마이드':'#C98F8F','병풀':'#8FBF9F','달팽이 점액':'#9FB4C7','폴리뉴클레오타이드':'#F0A878','엑토인':'#9AA7D6','스피큘':'#A8957C','콜라겐 마스크':'#E6B8C8','콜라겐':'#FFCB05','K뷰티':'#FFCB05'};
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
 const [geo,setGeo]=useState('전세계'),[period,setPeriod]=useState('월'),s=D.geo[GEO[geo]],[ship,setShip]=useShip();
 return <><div className="toolbar"><Seg value={geo} options={Object.keys(GEO)} onChange={setGeo} label="지역"/><Seg value={period} options={['월','주']} onChange={setPeriod} label="집계"/><Range value={range} set={setRange}/></div>
 <TableDock><div className="charts">
 {GROUPS.filter(g=>g.names.filter(n=>s[n]).length>1).map(g=><Trend key={geo+g.title} title={`${g.title} (${geo})`} s={s} names={g.names} off={g.off} period={period} range={range}/>)}
 {s[BIG]&&<Trend key={geo+BIG} title={`콜라겐 구글 검색량, 먹는 콜라겐 포함 (${geo})`} s={s} names={[BIG]} period={period} range={range}/>}
 {s[OWN]&&<Trend key={geo+OWN} title={`'K뷰티' 구글 검색량 (${geo})`} s={s} names={[OWN]} period={period} range={range}/>}
 <Silicon2View range={range} ship={ship}/>
 <div className="opts ship-switch"><button type="button" role="switch" aria-checked={ship} className={ship?'on':''} onClick={()=>setShip(!ship)}><i/>실리콘투 미국행 해상 화물</button></div>
 </div></TableDock>

 <Foot items={[['지수',"브랜드·성분 차트는 모두 같은 기준이라 차트가 달라도 숫자끼리 견줄 수 있습니다. 첫째·둘째 차트 브랜드를 통틀어 가장 높았던 주가 100이고, 전세계와 미국은 기준이 따로입니다. 'K뷰티' 차트만 자기 최고가 100이라 따로 봐야 합니다."],['26년 3~7월','서로 상관없는 검색어 수십 개가 구글에서 같이 튄 기간입니다. 100을 정할 때 뺐고, 넘는 값은 100에 붙였습니다.'],['콜라겐','먹는 콜라겐까지 섞인 말이라 다른 성분보다 훨씬 커서 따로 그렸습니다. 기준은 같아서 100을 넘는 숫자를 그대로 견줄 수 있습니다.'],['빠진 것','아직 크기를 못 잰 브랜드·성분은 재는 대로 나타납니다.'],
  ['폴란드행 수출','실리콘투가 유럽 물량을 폴란드 창고로 보내는 데서 어림한 값이고, 회사 공식 수치가 아닙니다. 다른 회사 물건도 섞여 있어 흐름만 보는 용도입니다. 기초(3304.99-1000)와 색조(3304.99-2000)만 더했습니다. ‘본사→폴란드 매출’은 실리콘투 본사가 폴란드 법인에 판 금액으로 공시한 값입니다.'],['지역별 매출','실리콘투가 공시한 연결 매출의 누계를 분기로 나눈 값입니다. 보고서에 나라 이름이 따로 안 나온 분기는 빈칸입니다.']]}/></>;
}
