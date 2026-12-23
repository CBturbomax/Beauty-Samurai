import {useId} from 'react';
import {usePhone} from '@/components/es-chart';
import {monthLabel} from '@/lib/beauty';
import {Panel} from '@/components/panel';
import data from '@/data/imports.json';

/* 'EU 전체(역외)'와 '나라별'은 세는 범위가 달라 같은 한국산도 비중이 다르다는 그림.
   비중은 최근 12개월 합(두 쪽 다 온 달까지)이라 매일 갱신 때 같이 바뀐다. 색은 위아래에서 같은 뜻: 노랑 한국 · 회청 EU 밖 · 초록 EU. */
type S=Record<string,(number|null)[]>;
type Cat={tot:S;kr:S;intra?:S};
const D=data as unknown as {meta:{months:string[]};importers:Record<string,{cats:Record<string,Cat>}>};
const KR='#FFCB05',OUT='#9FB4C7',EU='#7FC97F',DE='#D3AC55',INK='#0b0f14',BG='#10171f',W='#fff';

function shares(cat:string){
 const e=D.importers.EU27.cats[cat],d=D.importers.DE.cats[cat],intra=d.intra?.eur;if(!intra)return null;
 let z=D.meta.months.length-1;while(z>11&&[e.tot.eur,e.kr.eur,d.tot.eur,d.kr.eur,intra].some(a=>a[z]==null))z--;
 const sum=(a:(number|null)[])=>a.slice(z-11,z+1).reduce<number>((t,v)=>t+(v??0),0);
 const eu=sum(e.kr.eur)/sum(e.tot.eur)*100,kr=sum(d.kr.eur)/sum(d.tot.eur)*100,near=sum(intra)/sum(d.tot.eur)*100;
 return {eu,kr,near,span:`${monthLabel(D.meta.months[z-11])}~${monthLabel(D.meta.months[z])} 합계`};
}

export default function ScopeView({cat,name}:{cat:string;name:string}){
 const phone=usePhone(),id=useId().replace(/:/g,''),s=shares(cat);if(!s)return null;
 /* g: 판 크기와 글자 — PC 는 이름이 왼쪽, 폰은 이름이 위 */
 const g=phone?{w:364,h:214,gap:8,x0:12,x1:352,top:44,fh:88,bar:30,f:14,n:21,c1:104,m0:142,m1:222,r0:264}:{w:980,h:212,gap:12,x0:262,x1:958,top:18,fh:104,bar:40,f:20,n:32,c1:170,m0:520,m1:700,r0:788};
 const T=({x,y,t,c=W,f=g.f,a='middle',b=800}:{x:number;y:number;t:string;c?:string;f?:number;a?:'start'|'middle'|'end';b?:number})=><text x={x} y={y} fill={c} fontSize={f} fontWeight={b} textAnchor={a} dominantBaseline="central">{t}</text>;
 const Chip=({x,y,w,h,t,c,f}:{x:number;y:number;w:number;h:number;t:string;c:string;f?:number})=><g><rect x={x} y={y} width={w} height={h} fill={c}/><T x={x+w/2} y={y+h/2+1} t={t} c={INK} f={f}/></g>;
 const Arrow=({a,b,y,y2=y,c}:{a:number;b:number;y:number;y2?:number;c:string})=><line x1={a} y1={y} x2={b} y2={y2} stroke={c} strokeWidth={phone?2.5:4} markerEnd={`url(#${id}${c.slice(1)})`}/>;
 /* 칸 안에 들어가면 안에, 좁으면 막대 위에 왼쪽부터 차례로 적는다 */
 const lab=(t:string,v:number)=>v<1?`${t} 1% 미만`:`${t} ${Math.round(v)}%`,wide=(l:string)=>[...l].reduce((t,ch)=>t+(/[가-힣]/.test(ch)?.9:ch==='%'?.85:/[·\s]/.test(ch)?.27:.62),0)*g.f,fits=(t:string,v:number)=>(g.x1-g.x0)*v/100>wide(lab(t,v))+8;
 const Bar=({y,parts}:{y:number;parts:[string,number,string][]})=>{let x=g.x0,lx=g.x0;return <g>{parts.map(([t,v,c])=>{const w=(g.x1-g.x0)*v/100,at=x,l=lab(t,v),inside=fits(t,v),tx=Math.max(lx,at);x+=w;if(!inside)lx=tx+wide(l)+g.f*.8;return <g key={t}><rect x={at} y={y} width={w} height={g.bar} fill={c} stroke={INK} strokeWidth={w<8?.5:1.6}/>{inside?<T x={at+w/2} y={y+g.bar/2+1} t={l} c={INK}/>:<T x={tx} y={y-g.f*.72} t={l} c={c} a="start"/>}</g>;})}</g>;};
 const Row=({y,h,c,title,def}:{y:number;h:number;c:string;title:string;def:[string,string]})=><g><rect x={2} y={y+2} width={g.w-4} height={h-4} fill={BG} stroke={c} strokeWidth={3}/>{phone?<><T x={12} y={y+24} t={title} c={c} f={g.n} a="start"/><T x={g.w-12} y={y+25} t={def.join(' ')} f={14} a="end" b={700}/></>:<><T x={24} y={y+66} t={title} c={c} f={g.n} a="start"/><T x={24} y={y+108} t={def[0]} a="start" b={700}/><T x={24} y={y+136} t={def[1]} a="start" b={700}/></>}</g>;
 const half=(g.fh-(phone?8:12))/2,y1=g.top,tight=fits('한국산',s.eu)?(phone?20:18):0,h1=g.h-tight,o2=h1+g.gap,y2=o2+g.top,by=g.h-g.bar-(phone?10:16),out=(y:number)=><><Chip x={g.x0} y={y} w={g.c1} h={half} t="한국" c={KR}/><Chip x={g.x0} y={y+g.fh-half} w={g.c1} h={half} t="중국·미국 등" c={OUT}/></>;
 const a0=g.x0+g.c1+6,a1=g.m0-(phone?8:12),ew=g.x1-g.m0,cw=phone?56:112,cg=(ew-cw*3)/4,ch=phone?26:33,cy=y1+(phone?29:35);
 return <Panel title={`한국산 ${name} 비중이 EU 전체와 나라별로 다른 까닭`} src={`유로스타트, ${s.span}`}>
  <svg className="scope" viewBox={`0 0 ${g.w} ${o2+g.h}`} role="img" aria-label={`EU 전체는 EU 밖에서 들어온 것만 세어 한국산이 ${Math.round(s.eu)}%, 독일은 이웃 EU 나라에서 온 것까지 세어 한국산이 ${Math.round(s.kr)}%`}>
   <defs>{[KR,OUT,EU].map(c=><marker key={c} id={id+c.slice(1)} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill={c}/></marker>)}</defs>
   <Row y={0} h={h1} c={EU} title="EU 전체" def={['EU 밖에서','들어온 것만 센다']}/>
   {out(y1)}<Arrow a={a0} b={a1} y={y1+half/2} c={KR}/><Arrow a={a0} b={a1} y={y1+g.fh-half/2} c={OUT}/>
   <rect x={g.m0} y={y1} width={ew} height={g.fh} fill="none" stroke={EU} strokeWidth={3}/>
   <T x={g.m0+ew/2} y={y1+(phone?16:20)} t="EU 27개국" c={EU}/>
   {['프랑스','독일','폴란드'].map((t,i)=><g key={t}><rect x={g.m0+cg+i*(cw+cg)} y={cy} width={cw} height={ch} fill="none" stroke={t==='독일'?DE:EU} strokeWidth={2}/><T x={g.m0+cg+i*(cw+cg)+cw/2} y={cy+ch/2+1} t={t} c={t==='독일'?DE:EU}/></g>)}
   <T x={g.m0+ew/2} y={y1+g.fh-(phone?15:17)} t="안에서 오간 것은 안 센다" f={phone?13.5:18} b={700}/>
   <Bar y={by-tight} parts={[['한국산',s.eu,KR],['중국·미국 등',100-s.eu,OUT]]}/>
   <Row y={o2} h={g.h} c={DE} title="독일" def={['이웃 EU 나라에서','온 것까지 센다']}/>
   {out(y2)}<Arrow a={a0} b={a1} y={y2+half/2} c={KR}/><Arrow a={a0} b={a1} y={y2+g.fh-half/2} c={OUT}/>
   <rect x={g.m0} y={y2} width={g.m1-g.m0} height={g.fh} fill="none" stroke={DE} strokeWidth={3}/><T x={(g.m0+g.m1)/2} y={y2+g.fh/2} t="독일" c={DE} f={g.f*1.3}/>
   <Chip x={g.r0} y={y2} w={g.x1-g.r0} h={half} t="프랑스" c={EU}/><Chip x={g.r0} y={y2+g.fh-half} w={g.x1-g.r0} h={half} t="폴란드 등" c={EU}/>
   <Arrow a={g.r0-6} b={g.m1+(phone?8:12)} y={y2+half/2} c={EU}/><Arrow a={g.r0-6} b={g.m1+(phone?8:12)} y={y2+g.fh-half/2} c={EU}/>
   <Bar y={o2+by} parts={[['한국산',s.kr,KR],['중국·미국 등',100-s.kr-s.near,OUT],['이웃 EU',s.near,EU]]}/>
  </svg>
 </Panel>;
}
