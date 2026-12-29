import {StickerToggle,StickerTray,ReplyBody} from "./ReplySticker";
import {replyText,replyPreview,splitReply} from "../lib/stickers";
import {failure} from "./Failure";
import {ask} from "../components/Confirm";
import {createPortal} from "react-dom";
import {reactions} from "../data/community";
import {useLayoutEffect} from "react";
import {useBack} from "./Navigation";
import {useState,useRef,useEffect} from "react";
import {Link} from "react-router-dom";
import {Avatar,Feedback} from "./ClubUI";
import FeedLayer,{Glyph} from "./FeedLayer";
import {club} from "../api";
import {sound} from "../lib/sound";

export function HoldMenu({children,menu,label="Действия",className=""}){
  const hold=useRef(),start=useRef(null);
  const [open,set]=useState(false);
  const clear=()=>clearTimeout(hold.current);
  const panel=useRef(),box=useRef();
  const hide=()=>set(false);
  useBack(()=>{if(!open)return false;hide();return true;});
  useLayoutEffect(()=>{
    if(!open)return;
    const rect=box.current.getBoundingClientRect(),el=panel.current;
    const height=el.offsetHeight,wide=el.offsetWidth;
    const top=rect.bottom+height+6<innerHeight?rect.bottom+5:rect.top-height-5;
    el.style.left=Math.max(9,Math.min(innerWidth-wide-9,rect.left))+"px";
    el.style.top=Math.max(10,Math.min(innerHeight-height-10,top))+"px";
    const escape=e=>{if(e.key==="Escape")hide();};
    window.addEventListener("resize",hide);document.addEventListener("keydown",escape);
    return ()=>{window.removeEventListener("resize",hide);document.removeEventListener("keydown",escape);};
  },[open]);
  useEffect(()=>clear,[]);
  return <div ref={box} tabIndex={0} aria-haspopup="true" aria-expanded={open} aria-label="Удерживай, чтобы открыть действия и реакции"
    onKeyDown={e=>{if(e.target===box.current&&["ContextMenu","Enter"," "].includes(e.key)){e.preventDefault();set(true);}}}
    onClickCapture={e=>{if(open&&box.current.contains(e.target)){e.stopPropagation();e.preventDefault();}}}
    className={"hold "+className} onPointerDown={e=>{
    if(!e.isPrimary||(!e.target.closest(".audio-pill")&&e.target.closest("button:not(.reply-figure),a,textarea,audio,input")))return;
    clear();start.current=[e.clientX,e.clientY];
    const id=e.pointerId;
    hold.current=setTimeout(()=>{
      // Release on the original message even when the overlay covers the pointer.
      try{box.current?.setPointerCapture(id);}catch{}
      set(true);
    },370);
  }} onPointerMove={e=>{if(start.current&&Math.hypot(e.clientX-start.current[0],e.clientY-start.current[1])>9)clear();}}
    onPointerUp={clear} onPointerCancel={clear} onContextMenu={e=>{if(!e.target.closest("textarea,input,audio")){e.preventDefault();set(true);}}}>
    {children}
    {open&&createPortal(<div className="reaction-curtain" onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)hide();}}
      onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.preventDefault()}>
      <div ref={panel} className="hold-actions" role="group" aria-label={label}>{menu(hide)}</div>
    </div>,box.current.closest("dialog")||document.body)}
  </div>;
}
export function EmojiBar({items={},onPick,full=false}){
  const keys=full?reactions:Object.keys(items);
  if(!keys.length)return null;
  return <div className={"emoji-bar"+(full?" full":"")}>{keys.map(k=><button type="button" key={k} aria-pressed={!!items[k]?.mine} onClick={()=>onPick(items[k]?.mine?"":k)}>{k}{items[k]?.n||""}</button>)}</div>;
}

export default function Discuss({user,post,story=false,onClose,change=()=>{}}){
  const [rows,setRows]=useState([]),[more,setMore]=useState(false),[error,fail]=useState(""),[text,setText]=useState("");
  const [target,setTarget]=useState(null),[busy,setBusy]=useState(false);
  const [picker,showPicker]=useState(false),[sticker,setSticker]=useState(null);
  const draft=replyText(sticker,text);
  function compose(mode,c){
    const value=mode==="edit"?splitReply(c.body):{caption:"",sticker:null};
    setTarget(c?{mode,c}:null);
    setText(value.caption);setSticker(value.sticker);showPicker(false);
    if(c)input.current?.focus();
  }
  const path="discuss/"+(story?"story/":"post/")+post.id;
  const list=useRef(),input=useRef();
  async function load(before,scroll=true){
    const data=await club(user,path+(before?"?before="+before:""));
    const box=list.current,offset=before&&box?box.scrollHeight-box.scrollTop:0;
    setRows(old=>before?[...data.items,...old]:data.items);
    setMore(data.more);
    if(scroll)requestAnimationFrame(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight-offset;});
  }
  useEffect(()=>{load().catch(e=>fail(failure(e)));},[path]);
  async function act(action,comment,emoji){
    if(busy||action==="delete"&&!await ask("Удалить комментарий?"))return;
    setBusy(true);fail("");
    try{
      await club(user,path,{action,comment,emoji,text:draft});
      if(action==="write"||action==="edit"){compose();sound("drop");}
      change(action==="write"?1:action==="delete"?-1:0);
      if(action==="write")await load();
      else if(action==="delete")setRows(rows.filter(r=>r.id!==comment));
      else if(action==="edit")setRows(rows.map(r=>r.id===comment?{...r,body:draft,edited:true}:r));
      else{
        const data=await club(user,path+"?before="+(comment+1));
        const latest=data.items.at(-1);
        if(latest?.id===comment)setRows(rows.map(r=>r.id===comment?latest:r));
      }
    }catch(e){fail(failure(e));}finally{setBusy(false);}
  }
  const form=<div className="responses flow">
    <div className="comment-scroll" ref={list}>
      {more&&<button className="soft" onClick={()=>load(rows[0]?.id).catch(e=>fail(failure(e)))}>Раньше</button>}
      {!rows.length&&<small>Оставь первый комментарий</small>}
      {rows.map(c=>{
        const parent=rows.find(p=>p.id===c.parent);
        const select=mode=>compose(mode,c);
        const react=emoji=>act("react",c.id,emoji);
        return <HoldMenu key={c.id} className={"thread-comment"+(c.owner===user.id?" is-mine":"")+(c.parent?" is-reply":"")} menu={close=><>
          <EmojiBar full items={c.reactions} onPick={e=>{react(e);close();}}/>
          <button onClick={()=>{select("write");close();}}>Ответить</button>
          {user.id===c.owner?<button onClick={()=>{select("edit");close();}}>Изменить</button>:<Feedback inMenu subject={(story?"История":"Пост")+" №"+post.id+" комментарий №"+c.id}/>}
          {(user.admin||user.id===post.owner||user.id===c.owner)&&<button onClick={()=>{close();act("delete",c.id);}}>Удалить</button>}
        </>}>
          <Link className="signature" to={"/feed/author/"+c.owner}><Avatar profile={c.author}/><strong>{c.author.nickname}</strong></Link>
          {c.parent&&<blockquote>{parent?parent.author.nickname+" "+replyPreview(parent.body):"Ответ на более ранний комментарий"}</blockquote>}
          <ReplyBody body={c.body}/>
          <EmojiBar items={c.reactions} onPick={react}/>
          <small>{new Date(c.created).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}{c.edited?" изм.":""} <button type="button" onClick={()=>select("write")}>Ответить</button></small>
        </HoldMenu>;
      })}
    </div>
    {target&&<button type="button" className="reply-target" disabled={busy} onClick={()=>compose()}>
      <span>{target.mode==="edit"?"Изменение":"Ответ"} {target.c.author.nickname}</span> ×
    </button>}
    {error&&<p role="alert">{error}</p>}
    <StickerTray open={picker} sticker={sticker} disabled={busy} onPick={s=>{setSticker(s);showPicker(false);}}/>
    {draft.length>600&&<small role="alert">Сократи подпись на {draft.length-600} симв.</small>}
    <form onSubmit={e=>{e.preventDefault();if(!busy&&draft&&draft.length<=600)act(target?.mode||"write",target?.c.id);}}>
      <StickerToggle open={picker} disabled={busy} toggle={()=>showPicker(!picker)}/>
      <textarea ref={input} rows={2} maxLength={600} value={text} readOnly={busy} onChange={e=>setText(e.target.value)}
        onFocus={()=>showPicker(false)} aria-label="Комментарий" placeholder={sticker?"Подпись…":"Напиши пару слов…"}/>
      <button className="action" disabled={busy||!draft||draft.length>600} aria-label="Отправить"><Glyph name="send"/></button>
    </form>
  </div>;
  return story?form:<FeedLayer title="Комментарии" variant="comments-layer" onClose={onClose}>{form}</FeedLayer>;
}
