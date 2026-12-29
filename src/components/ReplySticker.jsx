import {useState} from "react";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faDice} from "@fortawesome/free-solid-svg-icons";
import Qualm from "./Qualm";
import {replyStickers,splitReply} from "../lib/stickers";

export function StickerToggle({open,toggle,disabled}){
  return <button type="button" className="sticker-switch" disabled={disabled}
    aria-label={open?"Скрыть стикеры":"Стикеры Квалма"} aria-expanded={open} onClick={toggle}>
    <Qualm face={open?"amazing":"good"} still/>
  </button>;
}

export function StickerTray({open,sticker,onPick,disabled}){
  if(open)return <div className="reply-picker" role="group" aria-label="Выбери стикер">
    <button type="button" className="sticker-dice" disabled={disabled} onClick={()=>{
      const choices=replyStickers.filter(item=>item!==sticker);
      onPick(choices[Math.floor(Math.random()*choices.length)]);
    }}><Icon icon={faDice}/><span>Сюрприз</span></button>
    {replyStickers.map(item=><button type="button" key={item.id} aria-pressed={item===sticker}
      aria-label={item.label} disabled={disabled} onClick={()=>onPick(item)}>
      <Qualm face={item.face} still/>{item.icon&&<i aria-hidden="true">{item.icon}</i>}
      <span>{item.label}</span>
    </button>)}
  </div>;
  if(!sticker)return null;
  return <div className="reply-attachment">
    <Qualm face={sticker.face} still/><b>{sticker.icon} {sticker.label}</b>
    <button type="button" disabled={disabled} onClick={()=>onPick(null)} aria-label="Убрать стикер">×</button>
  </div>;
}

function PlayfulSticker({sticker}){
  const [take,replay]=useState(0);
  return <button type="button" className="reply-figure" aria-label={"Стикер Квалма. "+sticker.label}
    title="Оживить стикер" onClick={()=>replay(n=>n+1)}>
    <span key={take} className={"reply-figure-art"+(take?" replay":"")}>
      <Qualm face={sticker.face} still/>{sticker.icon&&<i>{sticker.icon}</i>}
      {!!take&&<span className="sticker-sparks" aria-hidden="true">
        {[0,1,2,3,4,5].map(i=><i key={i} style={{"--angle":i*60+30+"deg"}}>{i%2?"✦":sticker.icon||"🌿"}</i>)}
      </span>}
    </span>
    <span>{sticker.label}</span>
  </button>;
}

export function ReplyBody({body,className}){
  const {sticker,caption}=splitReply(body);
  return <>
    {sticker&&<PlayfulSticker sticker={sticker}/>}
    {caption&&<p className={className}>{caption}</p>}
  </>;
}
