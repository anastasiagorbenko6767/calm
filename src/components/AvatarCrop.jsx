import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import FeedLayer from "./FeedLayer";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faRotateRight,faArrowsLeftRight} from "@fortawesome/free-solid-svg-icons";

const side=320;
const initial={x:0,y:0,turn:0,flip:false,zoom:1};
function geometry(photo,opts){
  const vertical=opts.turn%2===1;
  const w=vertical?photo.naturalHeight:photo.naturalWidth,h=vertical?photo.naturalWidth:photo.naturalHeight;
  const scale=side*opts.zoom/Math.min(w,h);
  const clip=(v,n)=>Math.max(-n,Math.min(v,n));
  return {scale,x:clip(opts.x,Math.max(0,(w*scale-side)/2)),y:clip(opts.y,Math.max(0,(h*scale-side)/2))};
}
export default function AvatarCrop({source,onClose,apply}){
  const [photo,load]=useState(null),[opts,set]=useState(initial),[error,fail]=useState("");
  const ref=useRef(null),drag=useRef(null);
  useEffect(()=>{
    const img=new Image(),url=typeof source==="string"?source:URL.createObjectURL(source);
    img.onload=()=>load(img);
    img.onerror=()=>fail("Не удалось открыть фото. Попробуй другое изображение.");
    img.src=url;
    return ()=>{img.onload=img.onerror=null;if(typeof source!=="string")URL.revokeObjectURL(url);};
  },[source]);
  useEffect(()=>{
    if(!photo)return;
    const ctx=ref.current.getContext("2d"),{x,y,scale}=geometry(photo,opts);
    ctx.save();ctx.fillStyle="#e1f4db";ctx.fillRect(0,0,side,side);
    ctx.translate(side/2+x,side/2+y);
    ctx.scale(opts.flip?-scale:scale,scale);
    ctx.rotate(opts.turn*Math.PI/2);
    ctx.drawImage(photo,-photo.naturalWidth/2,-photo.naturalHeight/2);
    ctx.restore();
  },[photo,opts]);
  function save(){
    const out=document.createElement("canvas");
    for(const size of [320,240,160,120]){
      out.width=out.height=size;
      out.getContext("2d").drawImage(ref.current,0,0,size,size);
      for(const q of [.86,.7,.5]){
        const data=out.toDataURL("image/jpeg",q);
        if(data.length<=30000){apply(data);return;}
      }
    }
    fail("Выбери другое фото.");
  }
  function move(x,y){const pos=geometry(photo,{...opts,x,y});set({...opts,x:pos.x,y:pos.y});}
  return createPortal(<FeedLayer title="Фото профиля" onClose={onClose} variant="crop-layer">
    <div className="crop-inner" onKeyDown={e=>{if(e.key==="Enter"&&e.target.type==="range")e.preventDefault();}}>
      <canvas ref={ref} width={side} height={side} aria-label="Передвинь фото пальцем или стрелками" tabIndex={0}
        onPointerDown={e=>{
          if(!e.isPrimary||!photo)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const {x,y}=geometry(photo,opts);
          drag.current={id:e.pointerId,x,y,left:e.clientX,top:e.clientY};
        }}
        onLostPointerCapture={()=>drag.current=null}
        onPointerMove={e=>{
          const d=drag.current;if(d?.id!==e.pointerId)return;
          const k=side/e.currentTarget.clientWidth;
          move(d.x+(e.clientX-d.left)*k,d.y+(e.clientY-d.top)*k);
        }}
        onKeyDown={e=>{
          if(!photo||!e.key.startsWith("Arrow"))return;
          e.preventDefault();
          const {x,y}=geometry(photo,opts);
          move(x+(e.key==="ArrowLeft"?-8:e.key==="ArrowRight"?8:0),y+(e.key==="ArrowDown"?8:e.key==="ArrowUp"?-8:0));
        }}/>
      <small>Передвинь фото внутри круга</small>
      <label>Масштаб <input type="range" min="1" max="4" step=".01" value={opts.zoom}
        onChange={e=>{const zoom=Number(e.target.value),ratio=zoom/opts.zoom;set({...opts,x:opts.x*ratio,y:opts.y*ratio,zoom});}}/></label>
      <div className="actions">
        <button type="button" className="soft" aria-label="Повернуть фото" onClick={()=>set({...opts,turn:(opts.turn+1)%4,x:-opts.y,y:opts.x})}><Icon icon={faRotateRight}/></button>
        <button type="button" className="soft" aria-label="Отразить фото" onClick={()=>set({...opts,flip:!opts.flip,x:-opts.x})}><Icon icon={faArrowsLeftRight}/></button>
        <button type="button" className="soft" onClick={()=>set(initial)}>Сбросить</button>
        <button type="button" className="action" disabled={!photo} onClick={save}>Готово</button>
      </div>
      {error&&<p role="alert">{error}</p>}
    </div>
  </FeedLayer>,document.body);
}
