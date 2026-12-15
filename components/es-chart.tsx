import {useEffect,useMemo,useState} from 'react';
import {number,Row} from '@/lib/beauty';

/* Earning-Samurai style SVG chart: big coloured value labels, yellow hover column with a tooltip,
   legend on/off and a period handle under the legend. No library, fixed viewBox scaled to the panel width. */

export const palette=['#FFCB05','#5B9BD5','#ED7D31','#62B786','#B995D2','#4DC4B9','#D3AC55','#E78A87'];
const named:Record<string,string>={'중화권':'#FFCB05','아시아':'#ED7D31','북미':'#5B9BD5','유럽':'#62B786','기타 지역':'#8996A5','코스맥스':'#FFCB05','한국콜마':'#5B9BD5','한국콜마(이노엔 제외)':'#5B9BD5','코스메카코리아':'#ED7D31','3사 합산':'#FFFFFF','전체':'#FFFFFF','기초':'#FFCB05','색조':'#5B9BD5','기타':'#ED7D31','미국':'#5B9BD5','일본':'#B995D2','동남아시아':'#ED7D31','중화권외':'#5B9BD5','생산능력':'#5B9BD5','생산실적':'#ED7D31','가동률':'#FFCB05','영국':'#5B9BD5','러시아':'#ED7D31','네덜란드':'#FFCB05','폴란드':'#62B786','프랑스':'#B995D2','독일':'#4DC4B9','튀르키예':'#D3AC55','에스토니아':'#E78A87'};
export const color=(k:string,i:number)=>named[k]||palette[i%palette.length];

const W=880,H=420,L=66,R=84,T=30,B=46;
const PW=W-L-R,PH=H-T-B;
const textW=(s:string,px:number)=>Array.from(s).reduce((w,c)=>w+(/[가-힣]/.test(c)?px:/[0-9]/.test(c)?px*.6:c===','||c==='.'?px*.3:px*.62),0);
const niceStride=(need:number,set:number[])=>set.find(s=>s>=need)??set.at(-1)!;
function niceTicks(lo:number,hi:number){if(lo===hi){hi=lo+1;}const raw=(hi-lo)/5,p=Math.pow(10,Math.floor(Math.log10(raw))),m=raw/p,step=(m<=1?1:m<=2?2:m<=2.5?2.5:m<=5?5:10)*p;const a=Math.floor(lo/step)*step,b=Math.ceil(hi/step)*step;const t:number[]=[];for(let v=a;v<=b+step/2;v+=step)t.push(Math.round(v*1e6)/1e6);return t;}
/* push label centres apart so no two overlap, keeping them inside [top,bottom] */
function spread<T extends {y:number}>(items:T[],gap:number,top:number,bottom:number){items.sort((a,b)=>a.y-b.y);for(let i=1;i<items.length;i++)if(items[i].y-items[i-1].y<gap)items[i].y=items[i-1].y+gap;const over=items.length?items.at(-1)!.y-bottom:0;if(over>0){items.at(-1)!.y-=over;for(let i=items.length-2;i>=0;i--)if(items[i+1].y-items[i].y<gap)items[i].y=items[i+1].y-gap;}if(items.length&&items[0].y<top){const d=top-items[0].y;items.forEach(it=>it.y+=d);}return items;}

type Props={rows:Row[];keys:string[];kind?:string;unit?:string;stack?:boolean;dual?:boolean;labels?:boolean;initialHidden?:string[];initialCount?:number};

export function Chart({rows:allRows,keys,kind='선',unit='',stack=false,initialHidden=[],initialCount}:Props){
  /* A newest period with no value for any series of this chart is not drawn. */
  let shown=allRows.length;while(shown>1&&keys.every(k=>allRows[shown-1][k]==null))shown--;
  const rows=shown===allRows.length?allRows:allRows.slice(0,shown);
  const n=rows.length;
  const start0=Math.max(0,n-(initialCount??n));
  const [hidden,setHidden]=useState<string[]>(initialHidden);
  const [win,setWin]=useState<[number,number]>([start0,n-1]);
  const [hover,setHover]=useState<number|null>(null);
  useEffect(()=>{setWin([start0,Math.max(0,n-1)]);setHover(null);},[n,start0,rows[0]?.x,rows.at(-1)?.x]);
  const lo=Math.min(win[0],Math.max(0,n-1)),hi=Math.min(Math.max(win[1],lo),n-1);
  const view=rows.slice(lo,hi+1);
  const visible=keys.filter(k=>!hidden.includes(k));
  const stacked=stack&&kind!=='선';
  const pctUnit=unit==='%';
  const f=(v:number|null|undefined)=>v==null?'—':number(v)+(pctUnit?'%':'');

  const g=useMemo(()=>{
    const m=view.length,step=PW/Math.max(m,1),cx=(i:number)=>L+step*(i+.5);
    /* stacked tops per row */
    const stacks=view.map(r=>{let up=0,down=0;const seg:Record<string,[number,number]>={};for(const k of visible){const v=r[k];if(v==null)continue;if(v>=0){seg[k]=[up,up+v];up+=v}else{seg[k]=[down+v,down];down+=v}}return {seg,up,down,total:visible.some(k=>r[k]!=null)?visible.reduce((t,k)=>t+(r[k]??0),0):null};});
    let vals:number[]=[];
    if(stacked)stacks.forEach(s=>{vals.push(s.up,s.down)});else view.forEach(r=>visible.forEach(k=>{if(r[k]!=null)vals.push(r[k])}));
    if(!vals.length)vals=[0,1];
    let y0=Math.min(0,...vals),y1=Math.max(...vals);if(kind!=='선')y0=Math.min(0,y0);
    const ticks=niceTicks(y0,y1);y0=ticks[0];y1=ticks.at(-1)!;
    const y=(v:number)=>T+(1-(v-y0)/(y1-y0||1))*PH;
    return {m,step,cx,stacks,ticks,y,y0,y1};
  },[view,visible.join('|'),stacked,kind]);
  const {m,step,cx,stacks,ticks,y}=g;

  /* x labels: monthly '26년 11월', quarterly '3Q26' */
  const monthly=/년 \d+월$/.test(view[0]?.x??'');
  const shortX=(s:string)=>monthly?s:s;
  const xNeed=(textW(monthly?'26년 11월':'3Q26',15)+14)/step;
  const xStride=niceStride(xNeed,monthly?[1,2,3,4,6,12,24]:[1,2,4,8,12]);
  /* value labels */
  const sample=f(Math.max(...view.flatMap(r=>visible.map(k=>Math.abs(r[k]??0))),0)*(pctUnit?1:1));
  const vNeed=(textW(sample,14)+10)/step;
  const vStride=niceStride(vNeed,monthly?[1,2,3,4,6,12,24]:[1,2,4,8,12]);
  const last=m-1;

  const valueLabels:{x:number;y:number;t:string;c:string}[]=[];
  for(let i=last-vStride;i>=0;i-=vStride){
    if(stacked){const tot=stacks[i].total;if(tot!=null)valueLabels.push({x:cx(i),y:y(stacks[i].up)-9,t:f(tot),c:'#FFFFFF'});continue;}
    const col=visible.filter(k=>view[i][k]!=null).map(k=>({x:cx(i),y:y(view[i][k])-11,t:f(view[i][k]),c:color(k,keys.indexOf(k))}));
    if(kind==='막대'&&!stack){col.forEach(c=>c.y-=0);}
    spread(col,16,T+8,H-B-4).forEach(c=>valueLabels.push(c));
  }
  const endLabels=spread(visible.filter(k=>view[last]?.[k]!=null).map(k=>{const v=view[last][k];const s=stacks[last]?.seg[k];const yy=stacked&&s?y((s[0]+s[1])/2):y(v);return {y:yy+6,t:f(v),c:color(k,keys.indexOf(k)),k};}),20,T+10,H-B);

  const linePath=(k:string)=>{let d='',pen=false;view.forEach((r,i)=>{const v=r[k];if(v==null){pen=false;return}d+=`${pen?'L':'M'}${cx(i).toFixed(1)} ${y(v).toFixed(1)} `;pen=true;});return d;};
  const areaPath=(k:string)=>{const pts=view.map((r,i)=>stacks[i].seg[k]?[i,stacks[i].seg[k]]:null).filter(Boolean) as [number,[number,number]][];if(!pts.length)return '';return 'M'+pts.map(([i,s])=>`${cx(i).toFixed(1)} ${y(s[1]).toFixed(1)}`).join(' L')+' L'+pts.slice().reverse().map(([i,s])=>`${cx(i).toFixed(1)} ${y(s[0]).toFixed(1)}`).join(' L')+' Z';};
  const barW=Math.min(34,step*(stack||visible.length<2?.68:.84));

  const hv=hover!=null&&hover<m?hover:null;
  const tipRight=hv!=null&&cx(hv)<W*.6;
  const toggle=(k:string)=>setHidden(h=>h.includes(k)?h.filter(x=>x!==k):[...h,k]);

  return <>
    <div className="legend" aria-label="차트 항목 표시">{keys.map((k,i)=><button key={k} aria-pressed={!hidden.includes(k)} onClick={()=>toggle(k)}><i style={{background:color(k,i)}}/>{k}</button>)}</div>
    {n>2&&<div className="es-range"><span className="es-rgl">{rows[lo]?.x}</span><div className="es-rg"><div className="es-rg-fill" style={{left:`${lo/(n-1)*100}%`,right:`${100-hi/(n-1)*100}%`}}/><input type="range" min={0} max={n-1} value={lo} aria-label="기간 시작" onChange={e=>{const v=Math.min(+e.target.value,hi-1);setWin([Math.max(0,v),hi])}}/><input type="range" min={0} max={n-1} value={hi} aria-label="기간 끝" onChange={e=>{const v=Math.max(+e.target.value,lo+1);setWin([lo,Math.min(n-1,v)])}}/></div><span className="es-rgl">{rows[hi]?.x}</span></div>}
    <div className="es-chart" onMouseLeave={()=>setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${keys.join(', ')} 차트`}>
        {ticks.map(t=><g key={t}><line x1={L} x2={W-R} y1={y(t)} y2={y(t)} stroke={t===0?'#59636e':'#2a3542'} strokeWidth={t===0?1.4:1}/><text x={L-10} y={y(t)+5} textAnchor="end" className="es-ytick">{number(t)}{pctUnit?'%':''}</text></g>)}
        {hv!=null&&<rect x={cx(hv)-step/2} y={T} width={step} height={PH} fill="rgba(255,203,5,.13)"/>}
        {m>1&&<line x1={cx(last)} x2={cx(last)} y1={T} y2={H-B} stroke="#FFCB05" strokeOpacity={.55} strokeDasharray="4 4"/>}
        {view.map((r,i)=>(i===last||(last-i)%xStride===0)&&!(i!==last&&cx(last)-cx(i)<textW(r.x,15)+6)?<text key={i} x={cx(i)} y={H-B+26} textAnchor="middle" className={i===last?'es-xlast':'es-xtick'}>{shortX(r.x)}</text>:null)}
        {kind!=='선'&&visible.map(k=>{const c=color(k,keys.indexOf(k));if(kind==='면적'&&stacked)return <path key={k} d={areaPath(k)} fill={c} fillOpacity={.55} stroke={c} strokeWidth={1.6}/>;
          return <g key={k}>{view.map((r,i)=>{const v=r[k];if(v==null)return null;let a:number,b:number,x:number,w=barW;if(stacked){[a,b]=stacks[i].seg[k];x=cx(i)-w/2}else{const j=visible.indexOf(k);w=barW/visible.length;x=cx(i)-barW/2+j*w;a=Math.min(0,v);b=Math.max(0,v)}return <rect key={i} x={x} width={Math.max(w-.5,1)} y={y(b)} height={Math.max(y(a)-y(b),.5)} fill={hv===i?'#FFCB05':c} fillOpacity={hv===i?.92:1}/>})}</g>})}
        {kind==='선'&&visible.map(k=>{const c=color(k,keys.indexOf(k)),bold=['전체','3사 합산'].includes(k);return <g key={k}><path d={linePath(k)} fill="none" stroke={c} strokeWidth={bold?3.2:2.4} strokeLinejoin="round"/>{view.map((r,i)=>r[k]==null?null:<circle key={i} cx={cx(i)} cy={y(r[k])} r={hv===i?6.5:i===last?5:m<=36?3:0} fill={hv===i?'#FFCB05':c} stroke="#161d25" strokeWidth={1.4}/>)}</g>})}
        {valueLabels.map((l,i)=><text key={i} x={l.x} y={l.y} textAnchor="middle" fill={l.c} className="es-vn">{l.t}</text>)}
        {endLabels.map(l=><text key={l.k} x={cx(last)+(kind==='선'?10:barW/2+6)} y={l.y} fill={l.c} className="es-end">{l.t}</text>)}
        {view.map((_,i)=><rect key={i} x={cx(i)-step/2} y={T} width={step} height={PH+B} fill="transparent" onMouseEnter={()=>setHover(i)} onPointerDown={()=>setHover(i)}/>)}
      </svg>
      {hv!=null&&<div className="es-tip" style={tipRight?{left:`${(cx(hv)+step/2+8)/W*100}%`}:{right:`${(W-cx(hv)+step/2+8)/W*100}%`}}><div className="es-tip-x">{view[hv].x}</div>{visible.filter(k=>view[hv][k]!=null).sort((a,b)=>view[hv][b]-view[hv][a]).map(k=><div key={k} className="es-tip-r"><span><i style={{background:color(k,keys.indexOf(k))}}/>{k}</span><b>{f(view[hv][k])}</b></div>)}{stacked&&stacks[hv].total!=null&&<div className="es-tip-r es-tip-t"><span>합계</span><b>{f(stacks[hv].total)}</b></div>}</div>}
    </div>
    <div className="latest-values">{visible.map(k=><div key={k}><span><i style={{background:color(k,keys.indexOf(k))}}/>{k} · {view[last]?.x}</span><b>{number(view[last]?.[k])}<small>{unit}</small></b></div>)}</div>
    <SeriesTable rows={view} allRows={rows} keys={visible} allKeys={keys} unit={unit} hover={hv} onHover={setHover}/>
  </>;
}

function downloadCsv(name:string,header:string[],values:(string|number|null|undefined)[][]){const encode=(v:unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';const csv='﻿'+[header,...values].map(r=>r.map(encode).join(',')).join('\r\n');const href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=href;a.download=name+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);}

/* Periods run down the rows (newest first) so the table never scrolls sideways. */
function SeriesTable({rows,allRows,keys,allKeys,unit,hover,onHover}:{rows:Row[];allRows:Row[];keys:string[];allKeys:string[];unit:string;hover:number|null;onHover:(i:number|null)=>void}){
  const p=unit==='%';const order=rows.map((_,i)=>i).reverse();
  return <div className="series"><div className="series-toolbar"><span>항목별 시계열 <span className="muted">· {unit==='M'?'mil USD':unit}</span></span><button className="link-button" onClick={()=>downloadCsv('화장품_시계열',['기간',...allKeys],allRows.map(r=>[r.x,...allKeys.map(k=>r[k]??null)]))}>이 표 CSV ↓</button></div>
    <div className="table-wrap series-v" onMouseLeave={()=>onHover(null)}><table><thead><tr><th>기간</th>{keys.map(k=><th key={k}><i style={{background:color(k,allKeys.indexOf(k))}}/>{k}</th>)}</tr></thead><tbody>{order.map((i,j)=><tr key={i} className={`${j===0?'last':''} ${hover===i?'hov':''}`} onMouseEnter={()=>onHover(i)}><th>{rows[i].x}</th>{keys.map(k=><td key={k}>{number(rows[i][k])}{rows[i][k]!=null&&p?'%':''}</td>)}</tr>)}</tbody></table></div></div>;
}

