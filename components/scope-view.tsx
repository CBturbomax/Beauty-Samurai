import {useId} from 'react';
import {usePhone} from '@/components/es-chart';
import {Panel} from '@/components/panel';

/* '역외 수입'과 '나라별 수입'은 세는 범위가 다르다는 그림 — CB 가 고른 그대로(숫자·막대 없음). 노랑 한국 · 회청 EU 밖 · 파랑 EU. 폰은 글이 위, 그림이 아래. */
const Y='#FFCB05',S='#9FB4C7',B='#74B0E4',INK='#0b0f14',W='#fff';

export default function ScopeView({name}:{name:string}){
 const phone=usePhone(),id=useId().replace(/:/g,''),f=phone?14:18,sw=phone?3:4;
 const T=({x,y,t,c=W,s=f,a='start'}:{x:number;y:number;t:string;c?:string;s?:number;a?:'start'|'middle'})=><text x={x} y={y} fill={c} fontSize={s} fontWeight={800} textAnchor={a}>{t}</text>;
 const Box=({x,y,w,h,t,c,s=f}:{x:number;y:number;w:number;h:number;t:string;c:string;s?:number})=><g><rect x={x} y={y} width={w} height={h} fill={c} stroke={INK} strokeWidth={1.5}/><T x={x+w/2} y={y+h/2+s*.34} t={t} c={INK} s={s} a="middle"/></g>;
 const Go=({a,b,y,c,dash}:{a:number;b:number;y:number;c:string;dash?:string})=><line x1={a} y1={y} x2={b} y2={y} stroke={c} strokeWidth={sw} strokeDasharray={dash} markerEnd={`url(#${id}${c.slice(1)})`}/>;
 const Zone=({y,h,c}:{y:number;h:number;c:string})=><rect x={phone?2:3} y={y} width={phone?360:874} height={h} fill="#1b232c" stroke={c} strokeWidth={3}/>;
 const Lines=({x,y,d,t}:{x:number;y:number;d:number;t:string[]})=><>{t.map((s,i)=><T key={s} x={x} y={y+i*d} t={s}/>)}</>;
 const from=(x:number,y:number,w:number,h:number,d:number,end:number,list:[string,string][])=>list.map(([t,c],i)=><g key={t}><Box x={x} y={y+i*d} w={w} h={h} t={t} c={c}/><Go a={x+w+4} b={end} y={y+i*d+h/2} c={c}/></g>);
 const out:[string,string][]=[['한국',Y],['중국',S],['미국',S]],near:[string,string][]=[['한국',Y],['프랑스',B],['폴란드',B]];
 return <Panel title={`한국산 ${name} 비중이 EU 전체와 나라별로 다른 까닭`}>
  <svg className="scope" viewBox={phone?'0 0 364 446':'0 0 880 412'} role="img" aria-label="역외 수입은 EU 밖에서 들어온 것만 세어 한국산 비중이 크고, 나라별 수입은 이웃 EU 나라에서 온 것까지 세어 한국산 비중이 작다">
   <defs>{[Y,S,B].map(c=><marker key={c} id={id+c.slice(1)} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill={c}/></marker>)}</defs>
   {phone?<>
    <Zone y={2} h={216} c={Y}/><T x={14} y={30} t="역외 수입" c={Y} s={21}/><Lines x={14} y={53} d={20} t={['EU 밖에서 들어온 것만 세요','→ 한국산 비중이 커요']}/>
    {from(14,88,62,32,41,124,out)}
    <rect x={136} y={86} width={212} height={118} fill="none" stroke={B} strokeWidth={3}/><T x={242} y={107} t="EU 27개국" c={B} s={15} a="middle"/>
    <Box x={146} y={122} w={62} h={32} t="프랑스" c={B}/><Box x={276} y={122} w={62} h={32} t="독일" c={B}/><Go a={213} b={265} y={138} c={B} dash="5 5"/>
    <T x={242} y={185} t="EU 안에서 오간 건 안 세요" a="middle"/>
    <Zone y={228} h={216} c={B}/><T x={14} y={256} t="나라별 수입" c={B} s={21}/><T x={116} y={255} t="예: 독일"/><Lines x={14} y={279} d={20} t={['이웃 EU 나라에서 온 것까지 다 세요','→ 한국산 비중이 작아요']}/>
    {from(14,314,62,32,41,214,near)}
    <Box x={226} y={312} w={122} h={118} t="독일" c={B} s={21}/>
   </>:<>
    <Zone y={3} h={196} c={Y}/><T x={24} y={49} t="역외 수입" c={Y} s={26}/><Lines x={24} y={87} d={27} t={['EU 밖에서','들어온 것만 세요','→ 한국산 비중이 커요']}/>
    {from(300,25,96,40,54,520,out)}
    <rect x={534} y={19} width={324} height={164} fill="none" stroke={B} strokeWidth={3}/><T x={696} y={49} t="EU 27개국" c={B} s={20} a="middle"/>
    <Box x={552} y={79} w={92} h={40} t="프랑스" c={B}/><Box x={748} y={79} w={92} h={40} t="독일" c={B}/><Go a={650} b={732} y={99} c={B} dash="7 7"/>
    <T x={696} y={159} t="EU 안에서 오간 건 안 세요" a="middle"/>
    <Zone y={213} h={196} c={B}/><T x={24} y={259} t="나라별 수입" c={B} s={26}/><Lines x={24} y={297} d={27} t={['예: 독일','이웃 EU 나라에서','온 것까지 다 세요','→ 한국산 비중이 작아요']}/>
    {from(300,235,96,40,54,656,near)}
    <Box x={672} y={231} w={186} h={160} t="독일" c={B} s={26}/>
   </>}
  </svg>
 </Panel>;
}
