import {createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState,ReactNode,Dispatch,SetStateAction} from 'react';
import {number,Row} from '@/lib/beauty';

/* Earning-Samurai segment-chart style SVG: lines (or bars), a number in the line's colour on every point that has room,
   the series name at the right end of each line, legend under the chart. No visible period bar: drag across the month
   labels left→right to zoom in, right→left to step back, double-click to go back to the default period.
   An amount chart and its YoY chart can share one period through `link` (labels, so the YoY's later start still lines up). */

export const palette=['#FFCB05','#5B9BD5','#ED7D31','#62B786','#B995D2','#4DC4B9','#D3AC55','#E78A87'];
const named:Record<string,string>={'대학/종합병원':'#5B9BD5','치과':'#62B786','안과':'#B995D2','한의학과':'#D3AC55','한약방':'#8996A5','성형외과':'#5B9BD5','피부과':'#FFCB05','약국':'#ED7D31','중국':'#ED7D31','대만':'#62B786','싱가포르':'#4DC4B9','홍콩':'#D3AC55','태국':'#E78A87','인도네시아':'#C77DA0','호주':'#B5C46A','카자흐스탄':'#A8957C','캐나다':'#7FB3A8','몽골':'#9AA7D6','중화권':'#FFCB05','아시아':'#ED7D31','북미':'#5B9BD5','유럽':'#62B786','기타 지역':'#8996A5','코스맥스':'#FFCB05','한국콜마':'#5B9BD5','한국콜마(이노엔 제외)':'#5B9BD5','코스메카코리아':'#ED7D31','3사 합산':'#FFFFFF','전체':'#FFFFFF','기초':'#FFCB05','색조':'#5B9BD5','기타':'#ED7D31','미국':'#5B9BD5','일본':'#B995D2','동남아시아':'#ED7D31','중화권외':'#5B9BD5','생산능력':'#5B9BD5','생산실적':'#ED7D31','가동률':'#FFCB05','영국':'#5B9BD5','러시아':'#ED7D31','네덜란드':'#FFCB05','폴란드':'#62B786','프랑스':'#B995D2','독일':'#4DC4B9','튀르키예':'#D3AC55','에스토니아':'#E78A87'};
export const color=(k:string,i:number)=>named[k]||(k.startsWith('기타 ')?'#8996A5':palette[i%palette.length]);

const W=880,L0=62,R=14,EX0=112,T=22,PH0=250;
/* real text width in the page's own font, so a number is centred and sized to its bar exactly */
let mctx:CanvasRenderingContext2D|null=null;
const mw=(t:string,px:number,wt=800)=>{if(typeof document==='undefined')return textW(t,px);mctx??=document.createElement('canvas').getContext('2d');if(!mctx)return textW(t,px);mctx.font=`${wt} ${px}px "42dot Sans", sans-serif`;return mctx.measureText(t).width;};
const FS=14,AX=15;
/* text on a coloured bar piece: dark ink on light colours, white on dark */
const lum=(c:string)=>{const m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c);if(!m)return .5;const [r,g,b]=[m[1],m[2],m[3]].map(h=>parseInt(h,16)/255);return .2126*r+.7152*g+.0722*b;};
const segInk=(c:string)=>lum(c)>.45?'#0b0f14':'#ffffff';
/* the piece's own colour, taken deep and dark: same hue as the bar, strong contrast on it */
/* the piece's colour lifted a little toward white, so the number reads as that colour on top of it (with a dark outline, like the line labels) */
const tint=(c:string,k=.3)=>{const m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c);if(!m)return '#ffffff';return '#'+[m[1],m[2],m[3]].map(h=>{const v=parseInt(h,16);return Math.round(v+(255-v)*k).toString(16).padStart(2,'0');}).join('');};
const shade=(c:string,k=.3)=>{const m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c);if(!m)return '#0b0f14';return '#'+[m[1],m[2],m[3]].map(h=>Math.round(parseInt(h,16)*k).toString(16).padStart(2,'0')).join('');};
const textW=(s:string,px:number)=>Array.from(s).reduce((w,c)=>w+(/[가-힣]/.test(c)?px:/[0-9]/.test(c)?px*.6:c===','||c==='.'?px*.3:px*.62),0);
function niceTicks(lo:number,hi:number){if(lo===hi){hi=lo+1;}const raw=(hi-lo)/4,p=Math.pow(10,Math.floor(Math.log10(raw))),m=raw/p,step=(m<=1?1:m<=2?2:m<=2.5?2.5:m<=5?5:10)*p;const a=Math.floor(lo/step)*step,b=Math.ceil(hi/step)*step;const t:number[]=[];for(let v=a;v<=b+step/2;v+=step)t.push(Math.round(v*1e6)/1e6);return t;}
/* '26년 11월' / '3Q26' -> month number, so a YoY chart that starts a year later still follows its amount chart's window */
function allKey(x:string):number|null{let r=/^(\d+)년 (\d+)월$/.exec(x);if(r)return +r[1]*12+(+r[2]-1);r=/^(\d)Q(\d+)$/.exec(x);if(r)return +r[2]*12+(+r[1]*3-1);return null;}

export type Link={win:[string,string]|null;set:(w:[string,string]|null)=>void;hist:[string,string][];hidden?:string[];setHidden?:Dispatch<SetStateAction<string[]>>;hov?:string|null;setHov?:(x:string|null)=>void};
type Props={rows:Row[];keys:string[];kind?:string;unit?:string;stack?:boolean;labels?:boolean;initialHidden?:string[];initialCount?:number;link?:Link;legend?:boolean;legendKeys?:string[];table?:string;plotH?:number;clip?:[number,number];fill?:boolean;slider?:boolean;tiers?:boolean;gesture?:boolean;compact?:boolean;pal?:Record<string,string>};

/* Tables are not drawn under their charts: each chart hands its table to the nearest TableDock, which lists them all
   below the charts, in page order, so an amount chart and its YoY chart sit right next to each other. */
type DockItem={title:string;rows:Row[];allRows:Row[];keys:string[];allKeys:string[];unit:string};
const DockCtx=createContext<((id:string,d:DockItem|null)=>void)|null>(null);
export const PanelTitle=createContext<string|undefined>(undefined);
export function TableDock({children}:{children:ReactNode}){
  const [items,setItems]=useState<[string,DockItem][]>([]);
  const reg=useCallback((id:string,d:DockItem|null)=>setItems(p=>{const i=p.findIndex(e=>e[0]===id);if(!d)return i<0?p:p.filter(e=>e[0]!==id);if(i<0)return [...p,[id,d]];const n=p.slice();n[i]=[id,d];return n;}),[]);
  return <DockCtx.Provider value={reg}>{children}{items.length>0&&<div className="dock"><div className="section-line dock-head"><h2>시계열 표</h2></div>{items.map(([id,d])=><SeriesTable key={id} {...d}/>)}</div>}</DockCtx.Provider>;
}

export function Chart({rows:allRows,keys,kind='선',unit='',stack=false,initialHidden=[],initialCount,link,legend=true,legendKeys,table,plotH,clip,fill=false,slider=false,tiers=false,gesture=false,compact=false,pal}:Props){
  const pcol=(k:string,i:number)=>pal?.[k]??color(k,i);
  /* compact: no names at the right end (legend below has them) — the bars get the width and the whole chart draws larger */
  const L=compact?50:L0,EX=compact?0:EX0,PW=W-L-R,VW=W+EX;
  const [,setFontTick]=useState(0);useEffect(()=>{(document as any).fonts?.ready?.then(()=>setFontTick(t=>t+1));},[]);
  /* clip: lines only — a point outside the band sits on the band's edge, its number still shows the real value */
  const cl=(v:number)=>clip&&kind==='선'?Math.max(clip[0],Math.min(clip[1],v)):v;
  const PH=plotH??PH0;
  /* A newest period with no value for any series of this chart is not drawn. */
  let shown=allRows.length;while(shown>1&&keys.every(k=>allRows[shown-1][k]==null))shown--;
  const rows=shown===allRows.length?allRows:allRows.slice(0,shown);
  const n=rows.length;
  const def:[number,number]=[Math.max(0,n-(initialCount??n)),Math.max(0,n-1)];
  const [ownHidden,setOwnHidden]=useState<string[]>(initialHidden);
  const hidden=link?.hidden??ownHidden,setHidden=link?.setHidden??setOwnHidden;
  const [own,setOwn]=useState<[string,string]|null>(null);
  const ownHist=useRef<[string,string][]>([]);
  /* hover is shared through link: the amount chart and its YoY chart light up the same month together */
  const [ownHov,setOwnHov]=useState<string|null>(null);
  const hovLab=link?.setHov?link.hov??null:ownHov;
  const [drag,setDrag]=useState<[number,number]|null>(null);
  const svgRef=useRef<SVGSVGElement>(null);
  const slideRef=useRef<{mode:'zoom'|'pan';x0:number;a:number;b:number}|null>(null);
  useEffect(()=>{setOwnHov(null);},[n,rows[0]?.x,rows.at(-1)?.x]);
  const winLab=link?link.win:own;
  /* label window -> indices; a start before this chart's first row clamps to the start */
  const idxOf=(x:string,end:boolean)=>{const i=rows.findIndex(r=>r.x===x);if(i>=0)return i;const xi=allKey(x);if(xi==null)return end?n-1:0;let j=rows.findIndex(r=>(allKey(r.x)??0)>=xi);if(j<0)j=n-1;return end&&(allKey(rows[j].x)??0)>xi?Math.max(0,j-1):j;};
  let lo=def[0],hi=def[1];
  if(winLab){lo=idxOf(winLab[0],false);hi=Math.max(lo,idxOf(winLab[1],true));}
  lo=Math.min(lo,Math.max(0,n-1));hi=Math.min(Math.max(hi,lo),n-1);
  const view=rows.slice(lo,hi+1);
  const visible=keys.filter(k=>!hidden.includes(k));
  const stacked=stack&&kind!=='선';
  const pctUnit=unit==='%';
  const f=(v:number|null|undefined)=>v==null?'—':number(v)+(pctUnit?'%':'');

  /* every period gets its own label; when they don't fit side by side they stand upright and the chart grows downward */
  const step0=PW/Math.max(view.length,1);
  const horiz=view.every(r=>textW(r.x,AX)+8<=step0);
  const xFs=horiz?AX:Math.max(9,Math.min(12,step0*.85));
  const tierInfo=tiers?view.map(r=>{let m=/^(\d+)년 (\d+)월$/.exec(r.x);if(m)return {top:String(+m[2]),yr:'20'+m[1]};m=/^(\d)Q(\d+)$/.exec(r.x);return m?{top:m[1]+'Q',yr:'20'+m[2]}:{top:r.x,yr:''};}):null;
  const B=tiers?52:horiz?40:Math.ceil(Math.max(0,...view.map(r=>textW(r.x,xFs))))+14,SL=0,H=T+PH+B+SL,BASE=T+PH;

  const dock=useContext(DockCtx),panelTitle=useContext(PanelTitle),tableTitle=table??panelTitle,id=useId();
  useEffect(()=>()=>dock?.(id,null),[dock,id]);
  useEffect(()=>{if(dock&&tableTitle)dock(id,{title:tableTitle,rows:view,allRows:rows,keys:visible,allKeys:keys,unit});},[dock,id,tableTitle,allRows,shown,lo,hi,visible.join('|'),keys.join('|'),unit]);

  const g=useMemo(()=>{
    const m=view.length,step=PW/Math.max(m,1),cx=(i:number)=>L+step*(i+.5);
    const stacks=view.map(r=>{let up=0,down=0;const seg:Record<string,[number,number]>={};for(const k of visible){const v=r[k];if(v==null)continue;if(v>=0){seg[k]=[up,up+v];up+=v}else{seg[k]=[down+v,down];down+=v}}return {seg,up,down,total:visible.some(k=>r[k]!=null)?visible.reduce((t,k)=>t+(r[k]??0),0):null};});
    let vals:number[]=[];
    if(stacked)stacks.forEach(s=>{vals.push(s.up,s.down)});else view.forEach(r=>visible.forEach(k=>{if(r[k]!=null)vals.push(cl(r[k]))}));
    if(!vals.length)vals=[0,1];
    let y0=Math.min(0,...vals),y1=Math.max(...vals);
    const ticks=niceTicks(y0,y1+(y1-y0)*.06);y0=ticks[0];y1=ticks.at(-1)!;
    const y=(v:number)=>T+(1-(v-y0)/(y1-y0||1))*PH;
    return {m,step,cx,stacks,ticks,y};
  },[view,visible.join('|'),stacked,clip?.join()]);
  const {m,step,cx,stacks,ticks,y}=g;
  const last=m-1;

  /* thin separators at each new year */
  const monthly=/년 \d+월$/.test(view[0]?.x??'');
  const newYear=(x:string)=>monthly?/ 1월$/.test(x):/^1Q/.test(x);

  const barW=fill&&stacked?Math.min(52,step*.95):Math.min(34,step*(stacked||visible.length<2?.72:.84));
  /* every point's number where it fits: newest period first, then back in time; above the point, else below, else skipped */
  /* one number size for every piece of the chart: the largest (14→11) at which every piece tall enough holds its number with room to spare */
  let segFz=14;if(fill&&stacked){const items:string[]=[];view.forEach((r,i)=>visible.forEach(k=>{const v=r[k],sg=stacks[i].seg[k];if(v==null||!sg)return;if(y(sg[0])-y(sg[1])>=17)items.push(f(v));}));while(segFz>11&&items.some(t=>mw(t,segFz)>barW-3&&mw(t,11)<=barW-3))segFz-=.5;}
  const placed:[number,number,number][]=[];
  const hit=(x:number,yy:number,w:number)=>placed.some(q=>Math.abs(q[0]-x)<(q[2]+w)/2+2&&Math.abs(q[1]-yy)<FS+1);
  const labs:{x:number;y:number;t:string;c:string}[]=[];
  const put=(x:number,yy:number,v:number,c:string,downFirst=false,upOnly=false)=>{const t=f(v),w=textW(t,FS);const o=upOnly?[-FS*.85,-FS*1.95,-FS*3.05]:[-FS*.85,FS*1.35,-FS*1.95,FS*2.45];const cand=(downFirst&&!upOnly?[o[1],o[0],o[3],o[2]]:o).map(d=>yy+d).filter(t=>t>T-8&&t<BASE-4);const ty=cand.find(t=>!hit(x,t,w));if(ty==null||x-w/2<L-6)return;placed.push([x,ty,w]);labs.push({x,y:ty,t,c});};
  for(let i=last;i>=0;i--){
    if(stacked){if(fill)continue;const s=stacks[i];if(s.total!=null)put(cx(i),y(s.up)-2,s.total,'#FFFFFF',false,true);continue;}
    const col=visible.filter(k=>view[i][k]!=null).sort((a,b)=>view[i][b]-view[i][a]);
    col.forEach((k,j)=>{const v=view[i][k],c=pcol(k,keys.indexOf(k));if(kind==='선')put(cx(i),y(cl(v)),v,c,j===col.length-1&&col.length>1);else{const jj=visible.indexOf(k),w=barW/visible.length;put(cx(i)-barW/2+jj*w+w/2,y(Math.max(0,v)),v,c);}});
  }
  /* Earning Samurai totals: same size everywhere (longest fits two slots), white, no outline; a total that would sit on one already written goes up a line */
  const totLabs:{x:number;y:number;t:string;fs:number}[]=[];
  if(fill&&stacked){const tots=view.map((_,i)=>stacks[i].total!=null&&stacks[i].up>0?f(stacks[i].up):'');const ml=Math.max(1,...tots.map(t=>t.length));const TF=Math.max(11,Math.min(15,Math.floor(step*1.8/(ml*.6))));const boxes:[number,number,number][]=[];
    tots.forEach((t,i)=>{if(!t)return;const w=mw(t,TF),x=cx(i);let yy=y(stacks[i].up)-6;for(let k=0;k<6&&boxes.some(q=>Math.abs(q[0]-x)<(q[2]+w)/2+2&&Math.abs(q[1]-yy)<TF+1);k++)yy-=TF+1;boxes.push([x,yy,w]);totLabs.push({x,y:yy,t,fs:TF});});}
  /* series names at the right end of each line (name only — the number is already on the last point) */
  const split=(k:string)=>textW(k,15)<=EX-8?[k]:k.includes('(')?[k.slice(0,k.indexOf('(')),k.slice(k.indexOf('('))]:k.includes(' ')?[k.slice(0,k.lastIndexOf(' ')),k.slice(k.lastIndexOf(' ')+1)]:[k];
  const ends=EX>0&&(kind==='선'||stacked)?visible.map(k=>{let i=last;while(i>=0&&view[i]?.[k]==null)i--;if(i<0||i<last-2)return null;const s=stacks[i]?.seg[k];const yy=stacked&&s?y((s[0]+s[1])/2):y(cl(view[i][k]));return {k,y:yy,c:pcol(k,keys.indexOf(k)),lines:split(k)};}).filter(Boolean) as {k:string;y:number;c:string;lines:string[]}[]:[];
  ends.sort((a,b)=>a.y-b.y);
  const gap=(a:{lines:string[]},b:{lines:string[]})=>(a.lines.length+b.lines.length)*8.5+3;
  for(let i=1;i<ends.length;i++)if(ends[i].y-ends[i-1].y<gap(ends[i-1],ends[i]))ends[i].y=ends[i-1].y+gap(ends[i-1],ends[i]);
  if(ends.length){const e=ends.at(-1)!,over=e.y+e.lines.length*8.5-(BASE-2);if(over>0){e.y-=over;for(let i=ends.length-2;i>=0;i--)if(ends[i+1].y-ends[i].y<gap(ends[i],ends[i+1]))ends[i].y=ends[i+1].y-gap(ends[i],ends[i+1]);}}

  const linePath=(k:string)=>{let d='',pen=false;view.forEach((r,i)=>{const v=r[k];if(v==null){pen=false;return}d+=`${pen?'L':'M'}${cx(i).toFixed(1)} ${y(cl(v)).toFixed(1)} `;pen=true;});return d;};
  const areaPath=(k:string)=>{const pts=view.map((r,i)=>stacks[i].seg[k]?[i,stacks[i].seg[k]]:null).filter(Boolean) as [number,[number,number]][];if(!pts.length)return '';return 'M'+pts.map(([i,s])=>`${cx(i).toFixed(1)} ${y(s[1]).toFixed(1)}`).join(' L')+' L'+pts.slice().reverse().map(([i,s])=>`${cx(i).toFixed(1)} ${y(s[0]).toFixed(1)}`).join(' L')+' Z';};

  const setHover=(i:number|null)=>{const x=i==null?null:view[i]?.x??null;if(link?.setHov)link.setHov(x);else setOwnHov(x);};
  const hvi=hovLab==null?-1:view.findIndex(r=>r.x===hovLab);const hv=hvi<0?null:hvi;
  const tipRight=hv!=null&&cx(hv)<W*.6;
  const toggle=(k:string)=>setHidden(h=>h.includes(k)?h.filter(x=>x!==k):[...h,k]);

  /* period by dragging over the month labels — nothing drawn for it until you drag */
  const setWin=(w:[string,string]|null)=>link?link.set(w):setOwn(w);
  const hist=link?link.hist:ownHist.current;
  const at=(clientX:number)=>{const r=svgRef.current!.getBoundingClientRect();const x=(clientX-r.left)/r.width*VW;return Math.max(0,Math.min(m-1,Math.floor((x-L)/step)));};
  const onDown=(e:React.PointerEvent)=>{if(m<2)return;(e.target as Element).setPointerCapture?.(e.pointerId);const i=at(e.clientX);setDrag([i,i]);};
  const onMove=(e:React.PointerEvent)=>{if(drag)setDrag([drag[0],at(e.clientX)]);};
  const onUp=()=>{if(!drag)return;const [a,b]=drag;setDrag(null);if(b>a){hist.push([view[0].x,view[last].x]);setWin([view[a].x,view[b].x]);}else if(b<a)setWin(hist.pop()??null);};
  /* tiers charts: no period bar — drag the date axis right to zoom in / left to zoom out (newest month stays put), drag inside the chart to move along time */
  const vx=(clientX:number)=>{const r=svgRef.current!.getBoundingClientRect();return (clientX-r.left)/r.width*VW;};
  const gStart=(mode:'zoom'|'pan')=>(e:React.PointerEvent)=>{(e.target as Element).setPointerCapture?.(e.pointerId);slideRef.current={mode:mode as any,x0:vx(e.clientX),a:lo,b:hi};};
  const gMove=(e:React.PointerEvent)=>{const d=slideRef.current as any;if(!d)return;const dx=vx(e.clientX)-d.x0;let na=d.a,nb=d.b;const len=d.b-d.a+1;
    if(d.mode==='zoom'){const nl=Math.max(6,Math.min(n,Math.round(len*Math.exp(-dx/420))));na=nb-nl+1;if(na<0){na=0;nb=Math.min(n-1,nl-1);}}
    else{if(Math.abs(dx)<4)return;const k=Math.round(-dx/step);na=Math.max(0,Math.min(n-len,d.a+k));nb=na+len-1;setHover(null);}
    if(na!==lo||nb!==hi)setWin([rows[na].x,rows[nb].x]);};
  const gEnd=()=>{slideRef.current=null;};
  const onDbl=()=>{hist.length=0;setWin(null);};

  return <>
    <div className="es-chart" onMouseLeave={()=>setHover(null)}>
      <svg ref={svgRef} viewBox={`0 0 ${VW} ${H}`} role="img" aria-label={`${keys.join(', ')} 차트`}>
        {ticks.map(t=><g key={t}><line x1={L} x2={W-R} y1={y(t)} y2={y(t)} stroke={t===0?'#59636e':'#232d38'} strokeWidth={t===0?1.4:1}/><text x={L-9} y={y(t)+5} textAnchor="end" className="es-ytick">{number(t)}{pctUnit?'%':''}</text></g>)}
        {!tierInfo&&view.map((r,i)=>i>0&&newYear(r.x)?<line key={'s'+i} x1={cx(i)-step/2} x2={cx(i)-step/2} y1={BASE+3} y2={BASE+B-2} stroke="rgba(255,255,255,.2)"/>:null)}
        {hv!=null&&<rect x={cx(hv)-step/2} y={T} width={step} height={PH} fill="rgba(255,203,5,.12)"/>}
        {drag&&drag[1]!==drag[0]&&<rect x={cx(Math.min(...drag))-step/2} y={T} width={step*(Math.abs(drag[1]-drag[0])+1)} height={PH} fill={drag[1]>drag[0]?'rgba(255,203,5,.16)':'rgba(91,155,213,.14)'}/>}
        {tierInfo&&(()=>{const every=step0>=17?1:step0>=9?3:12;const groups:{yr:string;a:number;b:number}[]=[];tierInfo.forEach((t,i)=>{const g=groups.at(-1);if(g&&g.yr===t.yr)g.b=i;else groups.push({yr:t.yr,a:i,b:i});});
          return <g>{tierInfo.map((t,i)=>{const mo=+t.top||0;const show=hv===i||i===last||every===1||((mo&&(mo-1)%every===0)||(!mo&&every<12))&&last-i>=Math.min(every,3);return show?<text key={'m'+i} x={cx(i)} y={BASE+20} textAnchor="middle" className="es-tick-m" style={hv===i||i===last?{fill:hv===i?'#FFCB05':'#FFFFFF',fontWeight:800}:undefined}>{t.top}</text>:null;})}
            {groups.map(g=>{const x1=cx(g.a)-step/2,x2=cx(g.b)+step/2,w=x2-x1;return <g key={g.yr+g.a}>{g.a>0&&<line x1={x1} x2={x1} y1={BASE+2} y2={BASE+B-4} stroke="rgba(255,255,255,.22)"/>}{w>=20&&<text x={(x1+x2)/2} y={BASE+44} textAnchor="middle" className="es-tick-y">{w>=46?g.yr:g.yr.slice(2)}</text>}</g>;})}</g>;})()}
        {!tierInfo&&view.map((r,i)=>horiz?<text key={i} x={cx(i)} y={BASE+25} textAnchor="middle" className={i===last?'es-xlast':'es-xtick'} style={hv===i?{fill:'#FFCB05'}:undefined}>{r.x}</text>:<text key={i} x={cx(i)} y={BASE+9} dy=".35em" transform={`rotate(-90 ${cx(i).toFixed(1)} ${BASE+9})`} textAnchor="end" className={i===last?'es-xlast':'es-xtick'} style={{fontSize:xFs,fontWeight:i===last?800:500,...(hv===i?{fill:'#FFCB05'}:{})}}>{r.x}</text>)}
        {kind!=='선'&&visible.map(k=>{const c=pcol(k,keys.indexOf(k));if(kind==='면적'&&stacked)return <path key={k} d={areaPath(k)} fill={c} fillOpacity={.55} stroke={c} strokeWidth={1.6}/>;
          return <g key={k}>{view.map((r,i)=>{const v=r[k];if(v==null)return null;let a:number,b:number,x:number,w=barW;if(stacked){[a,b]=stacks[i].seg[k];x=cx(i)-w/2}else{const j=visible.indexOf(k);w=barW/visible.length;x=cx(i)-barW/2+j*w;a=Math.min(0,v);b=Math.max(0,v)}const rect=<rect key={i} x={x} width={Math.max(w-.6,1)} y={y(b)} height={Math.max(y(a)-y(b),.5)} fill={c} fillOpacity={fill?1:hv===i?1:.9} rx={fill?1.5:0} stroke={fill?'#0b0f14':'#161d25'} strokeWidth={stacked?(fill?1:.8):0}/>;if(!stacked||kind!=='막대')return rect;
            /* number inside each stacked piece: across if it fits, else upright, else none (Earning Samurai style) */
            const t=f(v),h=y(a)-y(b),mid=(y(a)+y(b))/2,st={fontWeight:700,fill:segInk(c),pointerEvents:'none',fontVariantNumeric:'tabular-nums'} as const;let fs=12,lab=null;
            /* fill: one upright size for the whole chart, shrinking only a piece that is too short, so every piece that can hold a number gets one */
            if(fill){/* Earning Samurai: plain bold number, black on light pieces / white on dark, no outline; shrink to fit (down to 9), else upright, else none */
            const t=f(v),ink=segInk(c),st={fill:ink,fontWeight:800} as const;let fz=14;while(fz>9&&(mw(t,fz)>w+1||h<fz+2))fz--;
            if(mw(t,fz)<=w+1&&h>=fz+2)return <g key={i}>{rect}<text x={(x+w/2).toFixed(1)} y={(mid+fz*.36).toFixed(1)} textAnchor="middle" className="es-seg" style={{...st,fontSize:fz}}>{t}</text></g>;
            let fv=Math.min(14,Math.floor(w-2));while(fv>9&&mw(t,fv)>h-3)fv--;
            return <g key={i}>{rect}{fv>=9&&mw(t,fv)<=h-3?<text transform={`translate(${(x+w/2+fv*.36).toFixed(1)} ${mid.toFixed(1)}) rotate(-90)`} textAnchor="middle" className="es-seg" style={{...st,fontSize:fv}}>{t}</text>:null}</g>;}
            while(fs>11&&(textW(t,fs)>w-1||h<fs+2))fs--;
            if(textW(t,fs)<=w-1&&h>=fs+2)lab=<text x={cx(i)} y={mid+fs*.36} textAnchor="middle" style={{...st,fontSize:fs}}>{t}</text>;
            else{let fv=Math.min(13,Math.floor(w-1));while(fv>9&&textW(t,fv)>h-3)fv--;if(fv>=9&&textW(t,fv)<=h-3)lab=<text transform={`translate(${(cx(i)+fv*.36).toFixed(1)} ${mid.toFixed(1)}) rotate(-90)`} textAnchor="middle" style={{...st,fontSize:fv}}>{t}</text>;}
            return <g key={i}>{rect}{lab}</g>})}</g>})}
        {kind==='선'&&visible.map(k=>{const c=pcol(k,keys.indexOf(k)),bold=['전체','3사 합산'].includes(k);return <g key={k}><path d={linePath(k)} fill="none" stroke={c} strokeWidth={bold?3.2:2.6} strokeLinejoin="round"/>{view.map((r,i)=>r[k]==null?null:<circle key={i} cx={cx(i)} cy={y(cl(r[k]))} r={hv===i?6:m<=40?3.6:2.4} fill={c}/>)}</g>})}
        {totLabs.map((l,i)=><text key={'t'+i} x={l.x} y={l.y} textAnchor="middle" style={{fontSize:l.fs,fontWeight:800,fill:'#ffffff'}}>{l.t}</text>)}
        {labs.map((l:any,i)=><text key={i} x={l.x} y={l.y+FS*.36} textAnchor="middle" fill={l.c} className={stacked?'es-vn es-bare':'es-vn'} {...(l.fit&&l.fit<textW(l.t,FS)?{textLength:l.fit,lengthAdjust:'spacingAndGlyphs'}:{})}>{l.t}</text>)}
        {ends.map(e=><text key={e.k} x={W-R+8} y={e.y-(e.lines.length-1)*8.5+5} fill={e.c} className="es-end">{e.lines.map((s,i)=><tspan key={i} x={W-R+8} dy={i?17:0}>{s}</tspan>)}</text>)}
        {view.map((_,i)=><rect key={i} x={cx(i)-step/2} y={T} width={step} height={PH} fill="transparent" style={gesture?{cursor:'grab',touchAction:'pan-y'}:undefined} onMouseEnter={()=>setHover(i)} onPointerDown={gesture?(e)=>{setHover(i);gStart('pan')(e);}:()=>setHover(i)} onPointerMove={gesture?gMove:undefined} onPointerUp={gesture?gEnd:undefined} onPointerCancel={gesture?gEnd:undefined}/>)}
        {m>1&&!gesture&&<rect x={L} y={BASE} width={PW} height={B} fill="transparent" style={{cursor:'ew-resize',touchAction:'pan-y'}} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={()=>setDrag(null)} onDoubleClick={onDbl}/>}
        {n>1&&gesture&&<rect x={L} y={BASE} width={PW} height={B} fill="transparent" style={{cursor:'ew-resize',touchAction:'none'}} onPointerDown={gStart('zoom')} onPointerMove={gMove} onPointerUp={gEnd} onPointerCancel={gEnd} onDoubleClick={onDbl}/>}
      </svg>
      {hv!=null&&<div className="es-tip" style={tipRight?{left:`${(cx(hv)+step/2+8)/VW*100}%`}:{right:`${(VW-cx(hv)+step/2+8)/VW*100}%`}}><div className="es-tip-x">{view[hv].x}</div>{visible.filter(k=>view[hv][k]!=null).sort((a,b)=>view[hv][b]-view[hv][a]).map(k=><div key={k} className="es-tip-r"><span><i style={{background:pcol(k,keys.indexOf(k))}}/>{k}</span><b>{f(view[hv][k])}</b></div>)}{stacked&&stacks[hv].total!=null&&<div className="es-tip-r es-tip-t"><span>합계</span><b>{f(stacks[hv].total)}</b></div>}</div>}
    </div>
    {legend&&<div className="legend" aria-label="차트 항목 표시">{(legendKeys??keys).map((k,i)=><button key={k} aria-pressed={!hidden.includes(k)} onClick={()=>toggle(k)}><i style={{background:pcol(k,i)}}/>{k}</button>)}</div>}
  </>;
}

function downloadCsv(name:string,header:string[],values:(string|number|null|undefined)[][]){const encode=(v:unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';const csv='﻿'+[header,...values].map(r=>r.map(encode).join(',')).join('\r\n');const href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=href;a.download=name+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);}

/* Periods run down the rows (newest first) so the table never scrolls sideways. */
function SeriesTable({title,rows,allRows,keys,allKeys,unit}:DockItem){
  const p=unit==='%';const order=rows.map((_,i)=>i).reverse();
  return <div className={`series ${allKeys.length<=4?'half':''}`}><div className="series-toolbar"><span>{title} <span className="muted">· {unit==='M'?'mil USD':unit}</span></span><button className="link-button" onClick={()=>downloadCsv(title,['기간',...allKeys],allRows.map(r=>[r.x,...allKeys.map(k=>r[k]??null)]))}>CSV ↓</button></div>
    <div className="table-wrap series-v"><table><thead><tr><th>기간</th>{keys.map(k=><th key={k}><i style={{background:color(k,allKeys.indexOf(k))}}/>{k}</th>)}</tr></thead><tbody>{order.map((i,j)=><tr key={i} className={j===0?'last':''}><th>{rows[i].x}</th>{keys.map(k=><td key={k}>{number(rows[i][k])}{rows[i][k]!=null&&p?'%':''}</td>)}</tr>)}</tbody></table></div></div>;
}
