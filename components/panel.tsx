import {ReactNode} from 'react';
import {PanelTitle} from '@/components/es-chart';
import {RadioGroup,RadioGroupItem} from '@/components/ui/radio-group';

export function Seg({value,options,onChange,label='보기 설정'}:{value:string;options:string[];onChange:(s:string)=>void;label?:string}){return <RadioGroup value={value} onValueChange={onChange} aria-label={label} className="seg">{options.map(o=><label className="seg-option" key={o}><RadioGroupItem value={o}/>{o}</label>)}</RadioGroup>}
export function Range({value,set}:{value:string;set:(s:string)=>void}){return <Seg value={value} onChange={set} options={['1년','24개월','3년','5년','전체']} label="조회 기간"/>}
export function Panel({title,unit,note,controls,children,full=false,foot}:{title:string;unit?:string;note?:string;controls?:ReactNode;children:ReactNode;full?:boolean;foot?:ReactNode}){/* buttons sit above the card, outside it, so a capture of the card holds only the chart */const card=<section className={`panel ${full?'full':''}`}><div className="panel-head"><div><h3>{title}{unit&&<span className="unit">{unit}</span>}</h3></div></div><PanelTitle.Provider value={title}>{children}</PanelTitle.Provider></section>;return controls?<div className={`panel-block ${full?'full':''}`}><div className="panel-options panel-outside">{controls}</div>{card}</div>:card}
