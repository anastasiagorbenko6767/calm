import {feelings} from "../data/community";
import Qualm from "./Qualm";
import {moods} from "../data/moods";
const faces=moods.map(m=>"q:"+m.face);
function SymbolArt({symbol}){
  return faces.includes(symbol)?<Qualm still face={symbol.slice(2)} flower/>:symbol;
}
import {useRef} from "react";
export const newLayer=(symbol,src)=>({symbol,x:50,y:50,angle:0,scale:1,src});
const clamp=n=>Math.min(100,Math.max(0,n));
export function Layer({image,rows,selected,select,setRows,disabled,notebook=false}){
  const drag=useRef(null);
  const list=image&&!rows.some(r=>r.symbol==="photo")?[newLayer("photo"),...rows]:rows;
  return <div className="art-layer">{list.map((r,i)=>{
    const main=r.symbol==="photo",src=main?image:r.src;
    const move=!!select&&!disabled;
    return <div key={i} style={{left:r.x+"%",top:notebook?r.y:r.y+"%",transform:"translate(-50%,-50%) rotate("+r.angle+"deg) scale("+r.scale+")",pointerEvents:move?"auto":"none"}}
      className={(main?"photo-art":src?"scrap-art":"symbol-art")+(move&&selected===i?" picked":"")}
      onPointerDown={e=>{
        if(!move||!e.isPrimary)return;
        select(i);
        const box=e.currentTarget.parentNode.getBoundingClientRect();
        drag.current={i,r,box,x:e.clientX,y:e.clientY};
        e.currentTarget.setPointerCapture(e.pointerId);
      }} onLostPointerCapture={()=>{drag.current=null;}}
      onPointerMove={e=>{
        const d=drag.current;
        if(!move||!e.isPrimary||!d||d.i!==i)return;
        setRows(rows.map((obj,j)=>j!==i?obj:{...obj,x:clamp(d.r.x+100*(e.clientX-d.x)/d.box.width),y:notebook?Math.max(20,Math.min(d.box.height-20,d.r.y+e.clientY-d.y)):clamp(d.r.y+100*(e.clientY-d.y)/d.box.height)}));
      }}>{src?<img draggable={false} src={src} alt="Фото"/>:<SymbolArt symbol={r.symbol}/>}</div>;
  })}</div>;
}
export function LayerTools({rows,selected,select,setRows,notebook=false,position}){
  const current=rows[selected];
  function patch(key,value){setRows(rows.map((r,i)=>i===selected?{...r,[key]:value}:r));}
  return <div className="art-tools">
    <div>{[...faces,...feelings].map(k=><button type="button" key={k} aria-label={moods.find(m=>"q:"+m.face===k)?.label||k} disabled={rows.length>=(notebook?300:25)} onClick={()=>{select(rows.length);setRows([...rows,{...newLayer(k),y:notebook?position():48}]);}}><SymbolArt symbol={k}/></button>)}</div>
    {!!rows.length&&<div>{rows.map((r,i)=><button type="button" key={i} aria-pressed={i===selected} onClick={()=>select(i)}>{r.src||r.symbol==="photo"?"Фото":<SymbolArt symbol={r.symbol}/>}</button>)}</div>}
    {current&&<div className="fine">
      <label>Размер<input type="range" min=".2" max="4" step=".05" value={current.scale} onChange={e=>patch("scale",+e.target.value)}/></label>
      <label>Поворот<input type="range" min="-180" max="180" value={current.angle} onChange={e=>patch("angle",+e.target.value)}/></label>
      {current.symbol!=="photo"&&<button type="button" onClick={()=>{setRows(rows.filter((_,i)=>i!==selected));select(0);}}>Убрать</button>}
    </div>}
  </div>;
}