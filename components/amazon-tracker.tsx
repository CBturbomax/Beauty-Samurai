import {useEffect,useMemo,useState} from 'react';
import {Chart,TableDock,useLink,usePhone} from '@/components/es-chart';
import {Seg,Panel,Foot} from '@/components/panel';
import type {Row} from '@/lib/beauty';

/* 아마존 베스트셀러(뷰티 100위). 수집은 Amazon-Tracker 저장소가 매일 하고, 화면은 여기에만 있다.
   자료(data/beauty.json, 전송 20KB 남짓)는 이 탭을 열 때 받는다. 숫자는 그쪽 빌드가 만든 값을 그대로 쓴다. */
const URL_='https://cbturbomax.github.io/Amazon-Tracker/data/beauty.json',SRC='아마존 베스트셀러';
type Latest={date:string;ranks:Record<string,number>;prev:Record<string,number>;compared:boolean;out:Record<string,number>};
type Data={collected_at:string;countries:{cc:string;name:string}[];companies:{id:string;name:string}[];names:string[];kbeauty:string[];rivals:string[];
 grid:Record<string,{dates:string[];rows:[number,number][][]}>;lines:Record<string,Record<string,(number|null)[]>>;dates:string[];
 latest:Record<string,Latest>;products:Record<string,{name:string;company:string;ranks:Record<string,(number|null)[]>}>};

const KO:Record<string,string>={Medicube:'메디큐브',BIODANCE:'바이오던스',"d'alba":'달바',celimax:'셀리맥스',ANUA:'아누아',COSRX:'코스알엑스','Beauty of Joseon':'조선미녀','Dr.Althea':'닥터엘시아',LANEIGE:'라네즈','EQQUALBERRY':'이퀄베리','Dr.Melaxin':'닥터멜락신',
 CeraVe:'세라비',"L'Oréal Paris":'로레알',"L'Oréal Professionnel":'로레알 프로',"Maybelline New York":'메이블린','The Ordinary':'디오디너리','La Roche-Posay':'라로슈포제',Garnier:'가르니에','Essence Cosmetics':'에센스','Rimmel London':'림멜','NYX Professional Makeup':'닉스',Neutrogena:'뉴트로지나',Dove:'도브','by Amazon':'아마존 자체','Amazon Essentials':'아마존 에센셜','Amazon Basics':'아마존 베이직',PHILIPS:'필립스','Kérastase':'케라스타즈',Erborian:'에르보리앙',Wella:'웰라',eos:'이오에스',NIVEA:'니베아',Aveeno:'아비노',Mixa:'믹사',Cecotec:'세코텍','Just For Men':'저스트포맨','e.l.f.':'엘프','KIKO Milano':'키코',Aquaphor:'아쿠아퍼',Remington:'레밍턴','Calvin Klein':'캘빈클라인',Kitsch:'키치',Rilastil:'릴라스틸','Baylis & Harding':'베일리스하딩',BaByliss:'바비리스','Faith In Nature':'페이스인네이처',Revlon:'레블론','Revlon Professional':'레블론 프로',CANNI:'캐니',ghd:'지에이치디',Native:'네이티브','Luxéol':'뤽세올',Fria:'프리아',"Mrs. MEYER'S":'미세스마이어스','Old Spice':'올드스파이스',Gillette:'질레트',BIOLANE:'비올란',RITUALS:'리추얼스','Felce Azzurra':'펠체아주라','Tulipán Negro':'튤리판네그로',Clairol:'클레롤',Pantene:'팬틴',"Burt's Bees":'버츠비','grace & stella':'그레이스스텔라',SANCTUARY:'생추어리',Bellissima:'벨리시마',Lynx:'링스','Sol de Janeiro':'솔데자네이루',OLAPLEX:'올라플렉스'};
const ko=(b:string)=>KO[b]??b;
/* 업계 트렌드 탭과 같은 브랜드는 같은 색 */
const PAL:Record<string,string>={'메디큐브':'#74B0E4','바이오던스':'#ED7D31','달바':'#B58BE0','셀리맥스':'#7FC97F','아누아':'#4FC1C9','코스알엑스':'#A9C46C','조선미녀':'#FFCB05','닥터엘시아':'#E8799A',
 '로레알':'#E8799A','세라비':'#FFFFFF','라로슈포제':'#FFCB05','메이블린':'#7FC97F','디오디너리':'#B58BE0','에센스':'#D3AC55','니베아':'#9FB4C7','가르니에':'#A9C46C',
 '미국':'#74B0E4','영국':'#FFFFFF','프랑스':'#B58BE0','독일':'#FFCB05','이탈리아':'#7FC97F','스페인':'#ED7D31'};
/* 순위표 칸 바탕: 브랜드 색을 어두운 카드색과 섞는다 */
const tint=(b:string)=>`color-mix(in srgb,${PAL[ko(b)]??'#FFCB05'} 34%,#161d25)`;
const md=(d:string)=>`${+d.slice(5,7)}/${+d.slice(8)}`,day=(d:string)=>`${d.slice(2,4)}.${+d.slice(5,7)}.${+d.slice(8)}`;
const TOTAL='6개국 합계',ALL='전체',TOP=12;

function useData(){const [d,set]=useState<Data|null>(null),[bad,setBad]=useState(false),[n,retry]=useState(0);
 useEffect(()=>{const c=new AbortController();setBad(false);fetch(URL_,{signal:c.signal,cache:'no-cache'}).then(r=>{if(!r.ok)throw Error(String(r.status));return r.json();}).then(set).catch(()=>{if(!c.signal.aborted)setBad(true);});return()=>c.abort();},[n]);
 return {d,bad,retry:()=>retry(v=>v+1)};}

function Grid({d,k}:{d:Data;k:string}){
 const phone=usePhone(),n=phone?4:7,g=d.grid[k],last=g.dates.length,[end,setEnd]=useState(last),[hot,setHot]=useState<string|null>(null);useEffect(()=>setEnd(last),[k,last]);
 const e=Math.min(end,last),from=Math.max(0,e-n),cols=g.rows.slice(from,e);
 return <div className="amz-wrap"><div className="amz-nav"><button type="button" className="link-button" disabled={from===0} onClick={()=>setEnd(Math.max(n,e-n))} aria-label="이전 날짜">◀</button><button type="button" className="link-button" disabled={e===last} onClick={()=>setEnd(Math.min(last,e+n))} aria-label="다음 날짜">▶</button></div>
 <table className="amz-grid"><thead><tr><th/>{g.dates.slice(from,e).map((x,i)=><th key={x} className={from+i===last-1?'last':''}>{md(x)}</th>)}</tr></thead>
 <tbody>{Array.from({length:12},(_,r)=><tr key={r}><th>{r+1}</th>{cols.map((c,i)=>{const q=c[r];if(!q)return <td key={i}/>;const b=d.names[q[0]],kb=d.kbeauty.includes(b);return <td key={i} className={`${kb?'kb':''} ${hot?(hot===b?'hot':'dim'):''}`} style={kb?{background:tint(b)}:undefined} onMouseEnter={()=>setHot(b)} onMouseLeave={()=>setHot(null)}><div><span>{ko(b)}</span><b>{q[1]}</b></div></td>;})}</tr>)}</tbody></table></div>;
}

function Products({d,pick,picked}:{d:Data;pick:(k:string)=>void;picked:string}){
 const [co,setCo]=useState(ALL),[q,setQ]=useState(''),[more,setMore]=useState(false),phone=usePhone(),newest=Object.values(d.latest).map(l=>l.date).sort().at(-1);
 const rows=useMemo(()=>{const ks=new Set(d.countries.flatMap(c=>Object.keys(d.latest[c.cc]?.ranks??{})));
  return [...ks].map(k=>{const rs=d.countries.map(c=>d.latest[c.cc]?.ranks[k]).filter((v):v is number=>v!=null);return {k,p:d.products[k],best:Math.min(...rs),n:rs.length};}).sort((a,b)=>a.best-b.best||b.n-a.n);},[d]);
 const cname=(id:string)=>d.companies.find(c=>c.id===id)?.name??'',t=q.trim().toLowerCase();
 const show=rows.filter(r=>(co===ALL||cname(r.p.company)===co)&&(!t||(r.p.name+cname(r.p.company)).toLowerCase().includes(t)));
 return <Panel title="K뷰티 제품 순위" unit="위" src={SRC} controls={<><input className="amz-q" value={q} onChange={e=>setQ(e.target.value)} placeholder="제품 검색" aria-label="제품 검색"/><Seg value={co} options={[ALL,...d.companies.map(c=>c.name)]} onChange={setCo} label="회사"/></>}>
  <table className="amz-prod"><thead><tr><th>제품</th>{d.countries.map(c=>{const l=d.latest[c.cc];return <th key={c.cc}>{phone&&c.cc==='IT'?'이태리':c.name}{l&&l.date!==newest&&<small>{md(l.date)}</small>}</th>;})}</tr></thead>
  <tbody>{(more?show:show.slice(0,TOP)).map(({k,p})=><tr key={k} className={k===picked?'on':''} onClick={()=>pick(k)}><th><button type="button">{p.name}</button><small>{cname(p.company)}</small></th>{d.countries.map(c=>{const l=d.latest[c.cc],v=l?.ranks[k],was=l?.prev[k],ch=v!=null&&was!=null?was-v:0;
   return <td key={c.cc} className={v!=null&&v<=10?'top':''}>{v==null?(l?.out[k]!=null?<i className="down">이탈</i>:''):<>{v}{was==null?(l.compared?<i className="up">신규</i>:null):ch?<i className={ch>0?'up':'down'}>{ch>0?'▲':'▼'}{Math.abs(ch)}</i>:null}</>}</td>;})}</tr>)}</tbody></table>
  {show.length>TOP&&<button type="button" className="link-button amz-more" onClick={()=>setMore(v=>!v)}>{more?'접기':`나머지 ${show.length-TOP}개 보기`}</button>}
  {!show.length&&<div className="empty">100위 안에 없습니다.</div>}
 </Panel>;
}

function View({d}:{d:Data}){
 const [where,setWhere]=useState(TOTAL),[span,setSpan]=useState('30일'),[pid,setPid]=useState('');
 const k=where===TOTAL?'total':d.countries.find(c=>c.name===where)!.cc,g=d.grid[k];
 const cut=useMemo(()=>{const e=new Date(g.dates.at(-1)!+'T00:00:00Z');e.setUTCDate(e.getUTCDate()-29);return e.toISOString().slice(0,10);},[g]);
 const count=span==='전체'?g.dates.length:Math.max(2,g.dates.filter(x=>x>=cut).length);
 const mk=(bs:string[]):Row[]=>g.dates.map((x,i)=>({x:day(x),...Object.fromEntries(bs.map(b=>[ko(b),d.lines[k][b]?.[i]??null]))}));
 const lead=d.kbeauty[0],A=useMemo(()=>[lead,...d.rivals],[d]),B=useMemo(()=>d.kbeauty.slice(1).filter(b=>d.lines[k][b]?.slice(-count).some(v=>v)),[d,k,count]);
 const ra=useMemo(()=>mk(A),[d,k]),rb=useMemo(()=>mk(B),[d,k,B]),la=useLink(k+span),lb=useLink(k+span);
 const prod=d.products[pid]??d.products[Object.entries(d.latest.US?.ranks??{}).sort((a,b)=>a[1]-b[1])[0]?.[0]],id=Object.keys(d.products).find(x=>d.products[x]===prod)!;
 const cs=d.countries.filter(c=>prod.ranks[c.cc]?.slice(-(span==='전체'?999:30)).some(v=>v!=null)),pr=useMemo(()=>d.dates.map((x,i)=>({x:day(x),...Object.fromEntries(cs.map(c=>[c.name,prod.ranks[c.cc][i]]))})),[d,id,span]),lp=useLink(id+span);
 return <><div className="toolbar"><Seg value={where} options={[TOTAL,...d.countries.map(c=>c.name)]} onChange={setWhere} label="나라"/><Seg value={span} options={['30일','전체']} onChange={setSpan} label="기간"/></div>
 <TableDock><div className="charts">
  <Panel title={`브랜드 순위 (${where})`} unit="개" src={SRC}><Grid key={k} d={d} k={k}/></Panel>
  <Panel title={`메디큐브 vs 글로벌 브랜드 (${where})`} unit="개" src={SRC}><Chart rows={ra} keys={A.map(ko)} unit="개" pal={PAL} zero trim={false} link={la} initialCount={count}/></Panel>
  {B.length>0&&<Panel title={`그다음 K뷰티 브랜드 (${where})`} unit="개" src={SRC}><Chart rows={rb} keys={B.map(ko)} unit="개" pal={PAL} zero trim={false} link={lb} initialCount={count}/></Panel>}
  <Products d={d} picked={id} pick={x=>{setPid(x);requestAnimationFrame(()=>document.getElementById('amz-trend')?.scrollIntoView({behavior:'smooth',block:'start'}));}}/>
  <div id="amz-trend"><Panel title={`${prod.name} 순위 추이`} unit="위" src={SRC}><Chart rows={pr} keys={cs.map(c=>c.name)} unit="위" pal={PAL} invert trim={false} link={lp} initialCount={span==='전체'?pr.length:30}/></Panel></div>
 </div></TableDock>
 <Foot items={[['순위','아마존 뷰티 베스트셀러 100위 안에 든 제품 수가 많은 브랜드 순입니다. 색칠한 칸이 K뷰티입니다.'],['빈 날짜','아마존이 자동 접속을 막은 나라는 그날 자료가 없습니다. 6개국 합계는 여섯 나라를 모두 받은 날만 보여 줍니다. 제품 순위에서 나라 이름 밑에 날짜가 붙어 있으면 그날이 마지막으로 받은 날입니다.'],['26년 9월까지','직접 모은 캡처라 상위 브랜드만 있습니다.']]}/></>;
}

export default function AmazonTracker(){
 const {d,bad,retry}=useData();
 return <section aria-label="아마존 K뷰티">{d?<View d={d}/>:<div className="empty" role="status">{bad?<>자료를 받지 못했습니다.<br/><button type="button" className="retry" onClick={retry}>다시 받기</button></>:'불러오는 중…'}</div>}</section>;
}
