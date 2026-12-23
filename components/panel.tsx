import {ReactNode,useState} from 'react';
import {LegendSlot,PanelTitle} from '@/components/es-chart';
import {RadioGroup,RadioGroupItem} from '@/components/ui/radio-group';

export function Seg({value,options,onChange,label='보기 설정'}:{value:string;options:string[];onChange:(s:string)=>void;label?:string}){return <RadioGroup value={value} onValueChange={onChange} aria-label={label} className="seg">{options.map(o=><label className="seg-option" key={o}><RadioGroupItem value={o}/>{o}</label>)}</RadioGroup>}
export function Range({value,set}:{value:string;set:(s:string)=>void}){return <Seg value={value} onChange={set} options={['1년','24개월','3년','5년','전체']} label="조회 기간"/>}
const unitText=(u:string)=>u==='M'?'mil USD':u;
/* 카드 하나 = 차트 하나. 단추는 카드 위, 범례는 카드 아래 — 카드만 캡쳐하면 차트만 담긴다. */
export function Panel({title,tag,unit,src,controls,children}:{title:string;tag?:string;unit?:string;src?:string;controls?:ReactNode;children:ReactNode;full?:boolean;note?:string;foot?:ReactNode}){const [slot,setSlot]=useState<HTMLElement|null>(null);return <section className="block">{controls&&<div className="opts">{controls}</div>}<div className="card"><h2>{tag&&<><em className="tag">{tag}</em> </>}{title}{unit&&<> <span>(단위: {unitText(unit)})</span></>}</h2><PanelTitle.Provider value={title}><LegendSlot.Provider value={slot}>{children}</LegendSlot.Provider></PanelTitle.Provider>{src&&<div className="src">자료: {src}</div>}</div><div className="lg-slot" ref={setSlot}/></section>}
/* 맨 아래 설명 카드: 노란 낱말 + 한 줄 */
export function Foot({items}:{items:[string,ReactNode][]}){return <div className="card foot">{items.map(([b,t])=><p key={b}><b>{b}</b> {t}</p>)}</div>}
