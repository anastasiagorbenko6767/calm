import {useState} from "react";
import {createPortal} from "react-dom";
import {Avatar} from "./ClubUI";
import FeedLayer from "./FeedLayer";
import {fromHex,toHex} from "../lib/glow";

const clamp=n=>Math.min(1,Math.max(0,n));

export default function GlowDialog({draft,color,onClose,onApply}){
  const [hsv,setHSV]=useState(()=>fromHex(color));
  const [code,setCode]=useState(color);
  const {h,s,v}=hsv;
  const hex=toHex(hsv),valid=/^#?[\da-f]{6}$/i.test(code);
  function change(patch){
    const next={...hsv,...patch};
    setHSV(next);
    setCode(toHex(next));
  }
  function locate(e){
    const rect=e.currentTarget.getBoundingClientRect();
    change({s:clamp((e.clientX-rect.left)/rect.width),v:clamp(1-(e.clientY-rect.top)/rect.height)});
  }
  function enter(value){
    setCode(value);
    if(/^#?[\da-f]{6}$/i.test(value))setHSV(fromHex("#"+value.replace("#","")));
  }
  return createPortal(<FeedLayer variant="glow-dialog" title="Цвет свечения" onClose={onClose}>
    <form className="glow-studio" style={{"--tint":hex}} onSubmit={e=>{
      e.stopPropagation();e.preventDefault();if(valid)onApply(hex);
    }}>
      <div className="my-card">
        <div className={"look-preview cover-"+draft.cover}><Avatar profile={{...draft,glowColor:hex}}/></div>
      </div>
      <div className="tint-pad" style={{"--tone":"hsl("+h+" 100% 50%)"}}
        onPointerDown={e=>{if(e.isPrimary){e.currentTarget.setPointerCapture(e.pointerId);locate(e);}}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))locate(e);}}>
        <i style={{left:s*100+"%",top:(1-v)*100+"%"}}/>
        {["s","v"].map(key=><input key={key} type="range" min="0" max="100"
          aria-label={key==="s"?"Насыщенность":"Яркость"} value={Math.round(hsv[key]*100)}
          onChange={e=>change({[key]:Number(e.target.value)/100})}/>)}
      </div>
      <input className="hue-rail" type="range" aria-label="Оттенок" min="0" max="360" value={h} onChange={e=>change({h:Number(e.target.value)})}/>
      <div className="hex-line">
        <label htmlFor="glow-hex">Код цвета</label>
        <span><i/><input id="glow-hex" maxLength={7} value={code} spellCheck={false} autoComplete="off" aria-invalid={!valid}
          onChange={e=>enter(e.target.value.trim())}/></span>
      </div>
      {!valid&&<small role="alert">Введи шесть символов, например #83DBAD</small>}
      <div className="glow-choices">
        <button type="button" className="soft" onClick={onClose}>Отмена</button>
        <button className="action" disabled={!valid}>Применить</button>
      </div>
    </form>
  </FeedLayer>,document.body);
}
