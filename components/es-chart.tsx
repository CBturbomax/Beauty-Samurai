import {createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState,ReactNode,Dispatch,SetStateAction,PointerEvent as RPE} from 'react';
import {createPortal} from 'react-dom';
import {number,Row} from '@/lib/beauty';

/* 테크사무라이(shogun-cb.github.io/tech-samurai) 차트 엔진을 옮긴 것.
   PC 는 880 폭 판, 폰(600px 이하)은 420 폭 판에 따로 그려 글씨가 화면에서 크게 보인다.
   · 선: 점마다 선 색 숫자(최신부터 자리 잡고, 다른 숫자·선과 안 겹치는 곳을 찾는다), 선 오른쪽 끝에 이름
   · 쌓은 막대: 굵은 막대, 칸 안에 가로 검정 숫자, 위에 합계, 오른쪽 끝에 이름 (CB 가 의료관광에서 고른 모양)
   · 한 가지 막대: 위에 흰 숫자, 최신만 노랑
   · 날짜 줄을 왼→오로 끌면 확대, 오→왼은 바로 전 기간, 두 번 누르면 전체 기간. link 를 같이 쓰는 차트끼리 기간·범례·마우스 위치가 같다
   · 범례는 카드 밖 아래(Panel 이 자리를 준다) */

const C={Y:'#FFCB05',B:'#74B0E4',O:'#ED7D31',G:'#7FC97F',V:'#B58BE0',P:'#E8799A',T:'#4FC1C9',K:'#D3AC55',S:'#9FB4C7',R:'#C98F8F',L:'#A9C46C',W:'#FFFFFF'};
export const palette=[C.B,C.O,C.Y,C.G,C.P,C.V,C.T,C.K,C.S,C.R,C.L];
const named:Record<string,string>={
 '전체':C.W,'3사 합산':C.W,
 '아시아':C.O,'북미':C.B,'유럽':C.G,'중화권':C.Y,'기타 지역':C.S,'중동':C.V,'중남미':C.P,'오세아니아':C.T,'아프리카':C.K,'중화권외':C.B,'중화권비중':C.Y,'동남아시아':C.O,
 '기초':C.B,'색조':C.P,'기타':C.O,
 '코스맥스':C.Y,'한국콜마':C.B,'한국콜마(이노엔 제외)':C.B,'코스메카코리아':C.O,
 '성형외과':C.B,'피부과':C.Y,'약국':C.O,'기타 진료과':C.S,
 '한국':C.Y,'미국':C.B,'중국':C.O,'일본':C.V,'대만':C.G,'홍콩':C.K,'싱가포르':C.T,'태국':C.P,'인도네시아':C.R,'호주':C.L,'카자흐스탄':C.R,'캐나다':C.S,'몽골':C.L,
 '영국':C.B,'러시아':C.O,'네덜란드':C.L,'폴란드':C.T,'프랑스':C.V,'독일':C.K,'스페인':C.R,'이탈리아':C.P,'튀르키예':C.P,'에스토니아':C.R};
export const color=(k:string,i:number)=>named[k]||(k.startsWith('기타 ')?C.S:palette[i%palette.length]);

const FONT="'42dot Sans',sans-serif";
let mctx:CanvasRenderingContext2D|null=null;
const tw=(t:string,z:number)=>{mctx??=document.createElement('canvas').getContext('2d');if(!mctx)return t.length*z*.62;mctx.font=`800 ${z}px ${FONT}`;return mctx.measureText(t).width;};
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
/* 두 자리부터 정수, 한 자리만 소수 한 자리. % 는 늘 정수 */
const fmt=(v:number,pct:boolean)=>{if(pct)return `${Math.round(v)||0}%`;if(Math.abs(v)>=9.95||v===0)return Math.round(v).toLocaleString('en-US');return v.toFixed(1).replace(/\.0$/,'');};
/* '26년 11월' / '26년 11월 8일'(주간) / '3Q26' → 달 번호 (시작이 다른 차트끼리 기간을 맞출 때) */
const allKey=(x:string):number|null=>{let r=/^(\d+)년 (\d+)월(?: \d+일)?$/.exec(x);if(r)return +r[1]*12+(+r[2]-1);r=/^(\d)Q(\d+)$/.exec(x);if(r)return +r[2]*12+(+r[1]*3-1);return null;};

const PHONE='(max-width:600px)';
export function usePhone(){const [p,set]=useState(()=>typeof window!=='undefined'&&window.matchMedia(PHONE).matches);useEffect(()=>{const m=window.matchMedia(PHONE),f=()=>set(m.matches);f();m.addEventListener('change',f);return()=>m.removeEventListener('change',f);},[]);return p;}

export type Link={win:[string,string]|null;set:(w:[string,string]|null)=>void;hist:[string,string][];hidden?:string[];setHidden?:Dispatch<SetStateAction<string[]>>;hov?:string|null;setHov?:(x:string|null)=>void};
/* 금액 차트와 YoY 차트가 기간·범례·마우스 위치를 같이 쓰게 하는 끈. reset 이 바뀌면(분기↔월, 기간 단추) 기본 기간으로 돌아간다 */
export function useLink(reset:string,off:string[]=[]):Link{const [win,set]=useState<[string,string]|null>(null),hist=useRef<[string,string][]>([]),[hidden,setHidden]=useState<string[]>(off),[hov,setHov]=useState<string|null>(null);useEffect(()=>{set(null);hist.current.length=0;},[reset]);return {win,set,hist:hist.current,hidden,setHidden,hov,setHov};}
/* YoY 행을 금액 행과 같은 기간으로: 값 없는 앞뒤 칸은 빈칸으로 둔다. 금액이 하나도 없는 끝 기간은 둘 다 뺀다 */
export function pairRows(amount:Row[],growth:Row[],keys:string[]):[Row[],Row[]]{let n=amount.length;while(n>1&&keys.every(k=>amount[n-1][k]==null))n--;const a=amount.slice(0,n),m=new Map(growth.map(r=>[r.x,r]));return [a,a.map(r=>m.get(r.x)??{x:r.x})];}

type Props={rows:Row[];keys:string[];kind?:string;unit?:string;stack?:boolean;initialHidden?:string[];initialCount?:number;link?:Link;legend?:boolean;legendKeys?:string[];table?:string;clip?:[number,number];pal?:Record<string,string>;h?:number;hm?:number;trim?:boolean;zero?:boolean;/* 순위: 1위가 맨 위 */invert?:boolean;
 /* 예전 이름 — 받아도 쓰지 않는다 */ labels?:boolean;plotH?:number;fill?:boolean;slider?:boolean;gesture?:boolean};

/* 표는 차트 밑이 아니라 페이지 맨 아래에 모은다 */
type DockItem={title:string;rows:Row[];allRows:Row[];keys:string[];allKeys:string[];unit:string;pal?:Record<string,string>};
const DockCtx=createContext<((id:string,d:DockItem|null)=>void)|null>(null);
export const PanelTitle=createContext<string|undefined>(undefined);
/* Panel 이 카드 바로 아래에 만들어 둔 범례 자리 */
export const LegendSlot=createContext<HTMLElement|null|undefined>(undefined);
export function TableDock({children}:{children:ReactNode}){
  const [items,setItems]=useState<[string,DockItem][]>([]);
  const reg=useCallback((id:string,d:DockItem|null)=>setItems(p=>{const i=p.findIndex(e=>e[0]===id);if(!d)return i<0?p:p.filter(e=>e[0]!==id);if(i<0)return [...p,[id,d]];const n=p.slice();n[i]=[id,d];return n;}),[]);
  return <DockCtx.Provider value={reg}>{children}{items.length>0&&<div className="dock"><h2 className="dock-head">시계열 표</h2>{items.map(([id,d])=><SeriesTable key={id} {...d}/>)}</div>}</DockCtx.Provider>;
}

type Box=[number,number,number,number];
type Layout={w:number;H:number;l:number;step:number;t:number;bt:number;html:string};
const LINE=2.2;
function layout(o:{view:Row[];keys:string[];col:(k:string)=>string;names:string[];bar:boolean;pct:boolean;clip?:[number,number];H:number;m:boolean;latest:boolean;zero:boolean;invert?:boolean}):Layout{
  const {view,keys,col,bar,pct,clip,H,m}=o,N=Math.max(view.length,1),w=m?420:880,t=m?24:30,l=m?41:56;
  const stacked=bar&&keys.length>1;
  /* 긴 기간의 꺾은선: % 기호를 떼고(제목에 단위가 있다) 글씨를 줄여 숫자를 제 점 바로 위·아래에만 붙인다 */
  const long=N>(m?20:30),dense=!bar&&long;
  const nz=m?13:19,lim=m?84:132;
  const split=(k:string)=>tw(k,nz)<=lim?[k]:k.includes('(')?[k.slice(0,k.indexOf('(')),k.slice(k.indexOf('('))]:k.includes(' ')?[k.slice(0,k.lastIndexOf(' ')),k.slice(k.lastIndexOf(' ')+1)]:[k];
  const named=o.names.length>1,r=named?Math.max(...o.names.flatMap(split).map(s=>tw(s,nz)))+(m?17:31):m?8:14;
  const step=(w-l-r)/N,X=(i:number)=>l+step*(i+.5);
  const all=dense?view.flatMap(q=>keys.map(k=>q[k]).filter((v:any)=>v!=null)):[],wide=all.length?all.reduce((a:number,v:number)=>a+tw(fmt(pct?Math.round(v)||0:v,false),10),0)/all.length/10:1;
  const z=dense?Math.max(m?9:10.5,Math.min(m?11.5:14,step*1.12/wide)):m?(N>26?10.5:12):N>30?14:N>16?15.5:18;
  /* 주간 자료는 달이 바뀌는 칸에만 '26년 11월'로 적는다 */
  const wk=/일$/.test(view[0]?.x??''),ms=wk?step*4.345:step;
  /* 일별 자료('26.12.23')는 '12/23'로, 글씨가 안 붙을 만큼 띄엄띄엄(최신 날짜는 늘 보이게) 적는다 */
  const dy=/^\d+\.\d+\.\d+$/.test(view[0]?.x??''),lab=(x:string)=>wk?x.replace(/ \d+일$/,''):dy?x.replace(/^\d+\.(\d+)\.(\d+)$/,'$1/$2'):x;
  const xz=dy?(m?11:15):m?Math.max(8.5,Math.min(11.5,ms*.78)):Math.max(10.5,Math.min(15,ms*.78));
  /* 날짜가 서로 붙을 만큼 좁으면 1·4·7·10월만(더 좁으면 1·7월, 1월만) 적는다 */
  const need=xz*1.3/ms,every=dy?1:need<=1.06?1:need<=3?3:need<=6?6:12,mon=(x:string)=>{const k=allKey(x);return k==null?0:k%12;};
  const xw=Math.max(...view.map(q=>tw(lab(q.x),xz)),1),flat=dy||xw<ms-3,dn1=Math.max(1,Math.ceil((xw+9)/step)),bt=flat?(m?26:34):xw+18,base=H-bt,pw=base-t;
  const cl=(v:number)=>clip&&!bar?Math.max(clip[0],Math.min(clip[1],v)):v;
  const sum=(q:Row,neg=false)=>keys.reduce((a,k)=>{const v=q[k];return v==null||(v<0)!==neg?a:a+v;},0);
  let vals:number[]=bar?view.flatMap(q=>keys.some(k=>q[k]!=null)?[sum(q),sum(q,true)]:[]):view.flatMap(q=>keys.map(k=>q[k]).filter((v:any)=>v!=null).map(cl));
  if(!vals.length)vals=[0,1];
  let lo=Math.min(...vals),hi=Math.max(...vals);if(bar||o.zero)lo=Math.min(0,lo);const pad=(hi-lo||1)*(bar?.03:.09);hi+=pad;if(lo!==0||!(bar||o.zero))lo-=pad;
  const raw=(hi-lo)/4,p10=10**Math.floor(Math.log10(raw)),tk=[1,2,2.5,5,10].map(k=>k*p10).filter(k=>!dy||Number.isInteger(k)).find(k=>k>=raw)??1;
  if(o.invert){lo=1;hi=Math.max(hi,5);}
  const y=(v:number)=>o.invert?t+8+(pw-8)*(v-lo)/(hi-lo):t+pw*(1-(cl(v)-lo)/(hi-lo));
  let h='',top='';const box:Box[]=[],segs:Box[]=[];
  for(let v=o.invert?1:Math.ceil(lo/tk-1e-9)*tk;v<=hi;v=o.invert&&v===1&&tk>1?tk:v+tk){v=+v.toFixed(6);h+=`<line x1="${l}" x2="${w-r}" y1="${y(v)}" y2="${y(v)}" stroke="${v===0?'#53616e':'#2a3540'}"/><text x="${l-7}" y="${y(v)+(m?4:5)}" text-anchor="end" font-size="${m?11.5:16}" font-weight="700">${(+v.toFixed(2)).toLocaleString('en-US')}</text>`;}
  view.forEach((q,i)=>{if(dy&&(N-1-i)%dn1)return;if(every>1&&mon(q.x)%every)return;if(wk&&(!i||mon(q.x)===mon(view[i-1].x)))return;h+=flat?`<text x="${X(i)}" y="${base+(m?18:25)}" text-anchor="middle" font-size="${xz}" font-weight="700">${lab(q.x)}</text>`:`<text transform="translate(${X(i)+xz*.35},${base+8}) rotate(-90)" text-anchor="end" font-size="${xz}" font-weight="700">${lab(q.x)}</text>`;});
  const hit=(q:Box)=>box.some(k=>q[0]<k[2]&&q[2]>k[0]&&q[1]<k[3]&&q[3]>k[1]);
  const tops:Box[]=[];const ends:{y:number;k:string;i:number}[]=[],todo:{i:number;v:number;k:string;y:number}[]=[];
  if(bar){
    const bw=step*(stacked?.93:.74);
    /* 칸 숫자는 가로로, 칸에 들어가는 가장 큰 글씨. 쉼표는 한 차트에서 다 붙이거나 다 뗀다 */
    const cells:{x:number;mid:number;ch:number;t:string}[]=[];
    /* 쌓은 막대의 검은 테두리 굵기. 막대가 가늘면 같이 가늘어져 색을 덮지 않는다 */
    const ln=Math.min(LINE,bw*.07);
    view.forEach((q,i)=>{let up=0,dn=0;const edge:{at:number;h:number}[]=[];keys.forEach(k=>{const v=q[k];if(v==null)return;const a=v>=0?up:dn+v,b=v>=0?up+v:dn;if(v>=0)up=b;else dn=a;
        /* 칸끼리는 틈 없이 이어 붙이고(위 칸이 아래 칸을 반 픽셀 덮어 실금이 안 보이게) 경계에 검은 선을 긋는다. */
        const join=stacked,x0=X(i)-bw/2+(join?.4:0),w0=bw-(join?.8:0),lap=join&&a!==0?.5:0;
        h+=`<rect x="${x0.toFixed(1)}" width="${w0.toFixed(1)}" y="${y(b).toFixed(1)}" height="${(Math.max(1,y(a)-y(b))+lap).toFixed(1)}" fill="${col(k)}"${stacked?'':` class="p" data-i="${i}"`}/>`;
        if(join)edge.push({at:v>=0?y(a):y(b),h:y(a)-y(b)});
        if(stacked)cells.push({x:X(i),mid:(y(a)+y(b))/2,ch:y(a)-y(b),t:fmt(v,pct)});
        if(i===N-1||view.slice(i+1).every(e=>e[k]==null))ends.push({y:(y(a)+y(b))/2,k,i});});
      if(stacked&&edge.length){const L=X(i)-bw/2+.4,R=X(i)+bw/2-.4,o=Math.min(ln,step-bw+.8)/2;
        edge.forEach((e,j)=>{if(j)h+=`<line x1="${L.toFixed(1)}" x2="${R.toFixed(1)}" y1="${e.at.toFixed(1)}" y2="${e.at.toFixed(1)}" stroke="#0b0f14" stroke-width="${Math.min(ln,.5*Math.max(e.h,1),.5*Math.max(edge[j-1].h,1)).toFixed(2)}"/>`;});
        h+=`<path d="M${(L-o).toFixed(1)},${y(dn).toFixed(1)}V${(y(up)-o).toFixed(1)}H${(R+o).toFixed(1)}V${y(dn).toFixed(1)}" fill="none" stroke="#0b0f14" stroke-width="${(o*2).toFixed(2)}"/>`;}
      if(up)tops.push([X(i)-bw/2,y(up),X(i)+bw/2,base]);if(keys.some(k=>q[k]!=null))todo.push({i,v:stacked?up+dn:q[keys[0]],k:keys[0],y:y(up||dn)});});
    const mx=m?11:14,mn=m?7:9,comma=!cells.some(c=>c.ch>mn&&tw(c.t,m?9:11.5)>bw-2);
    cells.forEach(c=>{const s=comma?c.t:c.t.replace(/,/g,'');let f=Math.min(mx,c.ch-1);while(f>mn&&tw(s,f)>bw-2)f-=.5;if(f<mn||tw(s,f)>bw-1)return;const W=tw(s,f)/2;box.push([c.x-W,c.mid-f*.4,c.x+W,c.mid+f*.4]);h+=`<text x="${c.x.toFixed(1)}" y="${(c.mid+f*.36).toFixed(1)}" text-anchor="middle" font-size="${f}" font-weight="800" fill="#0b0f14" stroke="#0b0f14" stroke-width="${(f*.012).toFixed(2)}" stroke-linejoin="round">${s}</text>`;});
  }else keys.forEach(k=>{let d='',pen='M',last=-1;view.forEach((q,i)=>{const v=q[k];if(v==null){pen='M';return;}
      d+=pen+X(i).toFixed(1)+','+y(v).toFixed(1);if(pen==='L')segs.push([X(last),y(view[last][k]),X(i),y(v)]);pen='L';last=i;
      top+=`<circle class="p" data-i="${i}" cx="${X(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${m?(N>40?1.4:N>20?2:3):N>70?1.8:N>30?2.7:4.3}" fill="${col(k)}" stroke="#161d25" stroke-width="${dense?.7:1.3}"/>`;if(!dy||i===N-1||view[i-1]?.[k]!==v)todo.push({i,v,k,y:y(v)});});
    if(d)h+=`<path d="${d}" fill="none" stroke="${col(k)}" stroke-width="${dense?(m?1.5:2.1):m?2.3:3.2}" stroke-linejoin="round"/>`;
    if(last>=0)ends.push({y:y(view[last][k]),k,i:last});});
  /* 숫자: 최신부터, 다른 숫자·선과 안 겹치는 자리. 없으면 조금 작게 다시 찾고, 그래도 없으면 그 점만 비운다 */
  const cross=(q:Box)=>segs.reduce((c,[x1,y1,x2,y2])=>{if(x2<q[0]||x1>q[2])return c;const at=(x:number)=>y1+(y2-y1)*(x-x1)/(x2-x1||1),u=at(Math.max(q[0],x1)),v=at(Math.min(q[2],x2));return c+(Math.max(u,v)>q[1]+2&&Math.min(u,v)<q[3]-2?1:0);},0);
  /* 합계 글씨는 다 같은 크기로: 옆 막대 합계와 나란히 서게 */
  let bz=z;if(stacked){const W=Math.max(...todo.map(q=>tw(fmt(q.v,pct),10)),1);bz=Math.max(long?(m?9:11):m?9.5:12.5,Math.min(z,10*step*(long?1.5:1.12)/W));}
  else if(bar&&long)bz=Math.max(m?9:11,Math.min(z,step*1.5/Math.max(...todo.map(q=>tw(fmt(q.v,pct),10)),1)*10));
  /* 막대가 아주 촘촘하면 제 막대 바로 위에 들어가는 합계만, 솟은 달부터 적는다 */
  const slim=bar&&long&&step*1.8<todo.reduce((a,q)=>a+tw(fmt(q.v,pct),bz),0)/Math.max(todo.length,1),ty=new Map(todo.map(q=>[q.i,q.y]));
  const peak=(q:{i:number;y:number})=>{const a=ty.get(q.i-1)??q.y,b=ty.get(q.i+1)??q.y;return (a+b)/2-q.y;};
  const tol=bar&&long?step*.35:1,cover=(q:Box)=>tops.reduce((c,b)=>c+(q[0]<b[2]-tol&&q[2]>b[0]+tol&&q[3]>b[1]+1?1:0),0);
  /* 막대 숫자는 제 막대 바로 위에 붙인다: 서로 안 겹칠 때까지 모두 같이 조금씩 줄인다. 그래도 겹치는 것만 위로 띄운다 */
  let bigK=1.16;
  if(bar&&!slim&&todo.length){let few=1e9;const from=bz,floor=Math.min(from,Math.max(m?8.5:10.5,from*(stacked?.8:.7)));
    for(let f=from;f>=floor-.01;f-=.25)for(const bk of [1.16,1]){if(!few)break;const put:Box[]=todo.map(({i,v,y:py})=>{const zz=f*(o.latest&&i===N-1?bk:1),W=tw(fmt(v,pct),zz),hh=zz*.76,cx=Math.max(l+W/2-(m?4:6),Math.min(X(i),w-r+(named?W*.5:0),w-W/2-1)),by=py+(v<0?hh+4:-5);return [cx-W/2-.5,by-hh-1,cx+W/2+.5,by+1];});
      const c=put.reduce((a,p,i)=>a+(hit(p)||cover(p)||put.some((q,j)=>j<i&&p[0]<q[2]&&p[2]>q[0]&&p[1]<q[3]&&p[3]>q[1])?1:0),0);if(c<few){few=c;bz=f;bigK=bk;}}}
  /* 촘촘할 때: 꼭짓점은 바깥쪽에, 가까이 붙은 두 선은 위 선 숫자를 위로·아래 선 숫자를 아래로. 자리가 모자라면 꼭짓점부터 채운다 */
  const pt=new Map<string,number>(),byI:{k:string;y:number}[][]=view.map(()=>[]);if(dense)todo.forEach(q=>{pt.set(q.k+q.i,q.y);byI[q.i].push({k:q.k,y:q.y});});
  const bend=(q:{k:string;i:number;y:number})=>{const a=pt.get(q.k+(q.i-1)),b=pt.get(q.k+(q.i+1));return a==null&&b==null?0:((a??b!)+(b??a!))/2-q.y;};
  const near=(i:number,k:string,b:Box)=>{let c=0;for(let j=Math.max(0,i-1);j<=Math.min(N-1,i+1);j++)for(const e of byI[j])if(e.k!==k&&X(j)>b[0]-1&&X(j)<b[2]+1&&e.y>b[1]-2&&e.y<b[3]+2)c++;return c;};
  if(dense&&todo.length){const aw=todo.reduce((a,q)=>a+tw(fmt(q.v,false),z),0)/todo.length;const tight=step*1.7<aw;
    todo.sort((p,q)=>(q.i===N-1?1:0)-(p.i===N-1?1:0)||(tight?Math.abs(bend(q))-Math.abs(bend(p)):q.i-p.i)||q.v-p.v).forEach(q=>{const {i,v,k,y:py}=q,big=o.latest&&i===N-1,tx=fmt(pct?Math.round(v)||0:v,false),g=m?3.5:5,up=bend(q)>=0;
      for(const sc of big?[1.3,1.12,1,.88]:[1,.9]){const zz=z*sc,W=tw(tx,zz),hh=zz*.76;let best:[number,number,Box]|null=null,bs=99;
        for(const [lv,ls] of tight&&!big?[[0,0]]:[[0,0],[1,2.2]])for(const u of [true,false])for(const dx of [0,-W*.28,W*.28,-W*.5,W*.5]){if(lv&&Math.abs(dx)>W*.3)continue;
          const off=g+lv*(hh+1.5),by=u?py-off:py+off+hh,cx=Math.max(l+W/2-(m?4:6),Math.min(X(i)+dx,w-r+W*.5,w-W/2-1)),b:Box=[cx-W/2-.3,by-hh-.6,cx+W/2+.3,by+.6];
          if(b[1]<0||b[3]>base+2||hit(b)||(o.names.length>1&&b[2]>w-r+(m?11:19)))continue;
          if(tight&&!big&&(near(i,k,b)||cross(b)>2))continue;
          const sc2=ls+(u===up?0:.9)+Math.abs(dx)/W*.8+near(i,k,b)*1.6+cross(b)*.5;if(sc2<bs){bs=sc2;best=[cx,by,b];}}
        if(best){const [cx,by,b]=best as [number,number,Box];box.push(b);top+=`<text x="${cx.toFixed(1)}" y="${by.toFixed(1)}" text-anchor="middle" font-size="${zz.toFixed(1)}" font-weight="800" fill="${col(k)}" stroke="#161d25" stroke-width="${m?2:2.6}" paint-order="stroke">${tx}</text>`;break;}}});
  }else todo.sort((p,q)=>slim?(q.i===N-1?1:0)-(p.i===N-1?1:0)||peak(q)-peak(p):q.i-p.i||q.v-p.v).forEach(({i,v,k,y:py})=>{const big=o.latest&&i===N-1,tx=fmt(v,pct),g=m?5:8;
    for(const sc of big?[bar?bigK:1.16,1,.86,.76]:[1,.86,.76]){const zz=(bar?bz:z)*sc,W=tw(tx,zz),hh=zz*.76;let best:[number,number,Box]|null=null,bs=99;
      const cand=bar?(slim&&!big?[0]:[0,1,2,3,4]).map(n=>[0,(v<0?hh+4:-5)-n*(hh+3)]):[[0,-g],[0,g+hh],[W*.45,-g],[-W*.45,-g],[W*.45,g+hh],[-W*.45,g+hh],[0,-g-hh*1.1],[0,g+hh*2.1],[W*.5,-g-hh*1.1],[-W*.5,-g-hh*1.1],[W*.5,g+hh*2.1],[-W*.5,g+hh*2.1],[0,-g-hh*2.3],[0,g+hh*3.3],[0,-g-hh*3.5],[0,g+hh*4.5]];
      cand.forEach(([dx,dy],n)=>{const cx=Math.max(l+W/2-(m?4:6),Math.min(X(i)+dx,w-r+(named?W*.5:0),w-W/2-1)),by=py+dy,q:Box=[cx-W/2-.5,by-hh-1,cx+W/2+.5,by+1];if(q[1]<0||q[3]>base+2||hit(q)||(named&&q[2]>w-r+(m?11:19)))return;if(slim&&!big&&cover(q))return;const s=n*(bar&&long?.8:.35)+(bar?cover(q)*.55:cross(q)*1.5);if(s<bs){bs=s;best=[cx,by,q];}});
      if(best){const [cx,by,q]=best as [number,number,Box];box.push(q);top+=`<text x="${cx.toFixed(1)}" y="${by.toFixed(1)}" text-anchor="middle" font-size="${zz.toFixed(1)}" font-weight="800" fill="${bar?(big?C.Y:'#fff'):col(k)}" stroke="#161d25" stroke-width="${m?2.5:3.5}" paint-order="stroke">${tx}</text>`;break;}}});
  if(named){const g=m?14.5:21,E=ends.map(e=>({...e,s:split(e.k)})).sort((p,q)=>p.y-q.y),half=(e:{s:string[]})=>e.s.length*g/2;
    let min=t-g/2;E.forEach(e=>{e.y=Math.max(e.y,min+half(e));min=e.y+half(e);});let max=base+g*.3;[...E].reverse().forEach(e=>{e.y=Math.min(e.y,max-half(e));max=e.y-half(e);});
    E.forEach(e=>e.s.forEach((s,j)=>top+=`<text x="${w-r+(m?14:25)}" y="${(e.y-half(e)+g*(j+.5)+(m?4:6)).toFixed(1)}" font-size="${nz}" font-weight="800" fill="${col(e.k)}">${esc(s)}</text>`));}
  return {w,H,l,step,t,bt,html:`<g fill="#fff">${h}${top}</g>`};
}

export function Chart({rows:allRows,keys,kind='선',unit='',initialHidden=[],initialCount,link,legend=true,legendKeys,table,clip,pal,h,hm,trim=true,zero=false,invert=false}:Props){
  const phone=usePhone(),pcol=(k:string)=>pal?.[k]??color(k,(legendKeys??keys).indexOf(k));
  /* 글꼴이 한글 조각마다 따로 오므로, 이 차트에 쓰는 이름의 글자까지 다 온 뒤에 폭을 다시 잰다(안 그러면 선 끝 이름이 잘린다) */
  const fontText=(legendKeys??keys).join('')+'0123456789.,%+-';
  const [,setFontTick]=useState(0);useEffect(()=>{let on=true;Promise.all([document.fonts?.load("800 16px '42dot Sans'",fontText),document.fonts?.load("700 16px '42dot Sans'",'가나다 24년')]).then(()=>on&&setFontTick(t=>t+1)).catch(()=>{});return()=>{on=false};},[fontText]);
  const fontsReady=typeof document!=='undefined'&&!!document.fonts?.check("800 16px '42dot Sans'",fontText);
  /* 값이 하나도 없는 최신 기간은 그리지 않는다(짝 차트는 pairRows 가 맞춰 준다) */
  let shown=allRows.length;while(trim&&shown>1&&keys.every(k=>allRows[shown-1][k]==null))shown--;
  const rows=shown===allRows.length?allRows:allRows.slice(0,shown),n=rows.length;
  /* 폰은 판이 좁으니 기본 기간을 조금 짧게 */
  const cnt=Math.min(n,initialCount??n),def=phone&&cnt>14?Math.max(12,Math.round(cnt*.55)):cnt;
  const [ownHidden,setOwnHidden]=useState<string[]>(initialHidden),hidden=link?.hidden??ownHidden,setHidden=link?.setHidden??setOwnHidden;
  const [own,setOwn]=useState<[string,string]|null>(null),[ownHov,setOwnHov]=useState<string|null>(null);
  const hov=link?.setHov?link.hov??null:ownHov,setHov=link?.setHov??setOwnHov;
  const [sel,setSel]=useState<[number,number]|null>(null);
  const svgRef=useRef<SVGSVGElement>(null),boxRef=useRef<HTMLDivElement>(null);
  const win=link?link.win:own,setWin=(w:[string,string]|null)=>link?link.set(w):setOwn(w);
  const idxOf=(x:string,end:boolean)=>{const i=rows.findIndex(r=>r.x===x);if(i>=0)return i;const xi=allKey(x);if(xi==null)return end?n-1:0;let j=rows.findIndex(r=>(allKey(r.x)??0)>=xi);if(j<0)j=n-1;return end&&(allKey(rows[j].x)??0)>xi?Math.max(0,j-1):j;};
  let lo=Math.max(0,n-def),hi=n-1;if(win){lo=idxOf(win[0],false);hi=Math.max(lo,idxOf(win[1],true));}
  lo=Math.max(0,Math.min(lo,n-1));hi=Math.max(lo,Math.min(hi,n-1));
  const visible=keys.filter(k=>!hidden.includes(k)),pct=unit==='%',bar=kind!=='선';
  const view=useMemo(()=>rows.slice(lo,hi+1),[allRows,shown,lo,hi]);
  /* 높이는 처음 켜진 선 수로 정해 둔다 — 범례를 끄고 켤 때 화면이 출렁이지 않게 */
  const first=useMemo(()=>visible.length,[keys.join('|')]);
  const len=hi-lo+1,PH0=(phone?hm:h)??(bar?(first>1?(phone?380:480):(phone?290:340)):[0,phone?250:290,phone?300:360,phone?330:400,phone?360:430,phone?400:480,phone?430:540,phone?460:600][Math.min(first,7)]);
  /* 긴 기간은 판을 조금 높여 선 사이를 벌린다 */
  const PH=bar||visible.length<2||len<=(phone?20:30)?PH0:Math.round(PH0*(len>(phone?40:60)?1.35:1.2));
  const L=useMemo(()=>layout({view,keys:visible,col:pcol,names:(legendKeys??keys).filter(k=>!hidden.includes(k)),bar,pct,clip,H:PH,m:phone,latest:hi===n-1,zero,invert}),[view,visible.join('|'),keys.join('|'),bar,pct,clip?.join(),PH,phone,hi===n-1,zero,invert,fontsReady,pal,hidden.join('|')]);
  const X=(i:number)=>L.l+L.step*(i+.5);

  const dock=useContext(DockCtx),panelTitle=useContext(PanelTitle),slot=useContext(LegendSlot),tableTitle=table??panelTitle,id=useId();
  useEffect(()=>()=>dock?.(id,null),[dock,id]);
  useEffect(()=>{if(dock&&tableTitle)dock(id,{title:tableTitle,rows:view,allRows:rows,keys:visible,allKeys:keys,unit,pal});},[dock,id,tableTitle,view,visible.join('|'),keys.join('|'),unit]);

  const at=(e:RPE)=>{const r=svgRef.current!.getBoundingClientRect();return Math.max(0,Math.min(view.length-1,Math.floor(((e.clientX-r.left)/r.width*L.w-L.l)/L.step)));};
  const hv=hov==null?-1:view.findIndex(r=>r.x===hov),hot=hv>=0&&visible.some(k=>view[hv][k]!=null);
  const onUp=()=>{if(!sel)return;const [a,b]=sel;setSel(null);if(b>a)setWin([view[a].x,view[b].x]);else if(b<a){const k=hi-lo+1,s=Math.max(0,lo-k);setWin([rows[s].x,rows[s+k-1].x]);}};
  const all=()=>setWin([rows[0].x,rows[n-1].x]);
  /* 마우스를 올린 기간의 점(한 가지 막대)만 노랑으로 */
  useEffect(()=>{const s=svgRef.current;if(!s||!hot)return;const ps=[...s.querySelectorAll<SVGElement>(`.p[data-i="${hv}"]`)].map(e=>[e,e.getAttribute('fill')!] as const);ps.forEach(([e])=>e.setAttribute('fill',C.Y));return()=>ps.forEach(([e,f])=>e.setAttribute('fill',f));},[hot,hv,L]);
  const toggle=(k:string)=>setHidden(p=>p.includes(k)?p.filter(x=>x!==k):[...p,k]);
  const left=hot?X(hv)/L.w:0;
  const lk=legendKeys??keys,lg=legend&&lk.length>1?<div className="lg" role="group" aria-label="차트 항목 표시">{lk.map(k=><button key={k} type="button" className={hidden.includes(k)?'off':''} aria-pressed={!hidden.includes(k)} onClick={()=>toggle(k)}><i style={{background:pcol(k)}}/>{k}</button>)}</div>:null;
  return <>
    <div className="chart" ref={boxRef}>
      <svg ref={svgRef} viewBox={`0 0 ${L.w} ${L.H}`} role="img" aria-label={`${panelTitle??''} ${keys.join(', ')} 차트`} onPointerMove={e=>{if(!sel)setHov(view[at(e)]?.x??null);}} onPointerLeave={()=>setHov(null)} onDoubleClick={all}>
        {hot&&<rect x={X(hv)-L.step/2} y={L.t-10} width={L.step} height={L.H-L.t+10} fill="#FFCB05" opacity=".1"/>}
        <g dangerouslySetInnerHTML={{__html:L.html}}/>
        {sel&&sel[0]!==sel[1]&&<rect x={X(Math.min(...sel))-L.step/2} y={L.t} width={L.step*(Math.abs(sel[1]-sel[0])+1)} height={L.H-L.t} fill="#FFCB05" opacity=".16"/>}
        <rect x={0} y={L.H-L.bt} width={L.w} height={L.bt} fill="transparent" style={{cursor:'ew-resize',touchAction:'none'}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);const i=at(e);setSel([i,i]);}} onPointerMove={e=>{if(sel)setSel([sel[0],at(e)]);}} onPointerUp={onUp} onPointerCancel={()=>setSel(null)}/>
      </svg>
      {hot&&<div className="tip" style={left>.5?{right:`${(1-left)*100+2}%`}:{left:`${left*100+2}%`}}>{view[hv].x}{visible.filter(k=>view[hv][k]!=null).sort((a,b)=>(view[hv][b]-view[hv][a])*(invert?-1:1)).map(k=><div key={k} style={{color:pcol(k)}}>{k} {fmt(view[hv][k],pct)}</div>)}{bar&&visible.length>1&&<div>합계 {fmt(visible.reduce((s,k)=>s+(view[hv][k]??0),0),pct)}</div>}</div>}
    </div>
    {lg&&(slot===undefined?lg:slot&&createPortal(lg,slot))}
  </>;
}

function downloadCsv(name:string,header:string[],values:(string|number|null|undefined)[][]){const encode=(v:unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';const csv='\uFEFF'+[header,...values].map(r=>r.map(encode).join(',')).join('\r\n');const href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=href;a.download=name+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);}

/* 기간이 세로로 내려가는 표(최신이 위). 옆으로 밀지 않는다 */
function SeriesTable({title,rows,allRows,keys,allKeys,unit,pal}:DockItem){
  const p=unit==='%';const order=rows.map((_,i)=>i).reverse();
  return <div className={`series ${keys.length<=4?'half':''}`}><div className="series-toolbar"><h3>{title} <span>(단위: {unit==='M'?'mil USD':unit})</span></h3><button className="link-button" onClick={()=>downloadCsv(title,['기간',...allKeys],allRows.map(r=>[r.x,...allKeys.map(k=>r[k]??null)]))}>CSV ↓</button></div>
    <div className="table-wrap series-v"><table><thead><tr><th>기간</th>{keys.map(k=><th key={k} style={{color:pal?.[k]??color(k,allKeys.indexOf(k))}}>{k}</th>)}</tr></thead><tbody>{order.map((i,j)=><tr key={i} className={j===0?'last':''}><th>{rows[i].x}</th>{keys.map(k=><td key={k}>{unit==='지수'&&rows[i][k]!=null?fmt(rows[i][k],false):number(rows[i][k])}{rows[i][k]!=null&&p?'%':''}</td>)}</tr>)}</tbody></table></div></div>;
}
