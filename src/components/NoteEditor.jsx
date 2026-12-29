import { useState,useRef } from "react";
import {feelings} from "../data/community";
import Qualm from "./Qualm";
import {moods} from "../data/moods";

const formats=[["**","strong","Жирный","Ж"],["_","em","Курсив","К"],["__","u","Подчёркнутый","Ч"],["==","mark","Выделить","Ц"],["~~","s","Зачёркнутый","З"]];
const prompts=["Что сегодня приятно удивило?","За что хочется себя поблагодарить?","Что я хочу оставить в этом дне?","Чего мне хочется завтра?"];
const tokens=/(\[Квалм:(?:good|amazing|okay|meh|bad|awful)\]|\*\*[^*\n]+\*\*|__[^_\n]+__|_[^_\n]+_|==[^=\n]+==|~~[^~\n]+~~)/g;

// Entries remain plain text in the PIN-protected diary. Never insert user HTML.
function inline(line,depth=0){
  if(depth>5)return line;
  return line.split(tokens).map((text,key)=>{
    if(key%2===0)return text;
    if(text.startsWith("[Квалм:")){
      const mood=moods.find(m=>text==="[Квалм:"+m.face+"]");
      return <span className="sticker" key={key} role="img" aria-label={"Квалм "+mood.label}><Qualm face={mood.face}/></span>;
    }
    const [marker,Tag]=formats.slice().sort((a,b)=>b[0].length-a[0].length).find(([s])=>text.startsWith(s));
    return <Tag key={key}>{inline(text.slice(marker.length,-marker.length),depth+1)}</Tag>;
  });
}
export function Preview({note}){
  return <div className="note-preview">{note.split("\n").map((line,i)=>{
    const text=inline(line.slice(2));
    if(line.startsWith("# "))return <h3 key={i}>{text}</h3>;
    if(line.startsWith("> "))return <blockquote key={i}>{text}</blockquote>;
    if(line.startsWith("- "))return <div key={i}>✓ {text}</div>;
    return <div key={i}>{inline(line)}<br/></div>;
  })}</div>;
}
export default function NoteEditor({note,onChange,disabled}){
  const [preview,setPreview]=useState(false);
  const [message,setMessage]=useState("");
  const input=useRef(null);
  const history=useRef({before:[],after:[]});
  function update(text){
    if(text===note)return;
    history.current.before.push(note);
    if(history.current.before.length>80)history.current.before.shift();
    history.current.after=[];
    onChange(text);setMessage("");
  }
  function undo(from,to){
    const stack=history.current[from];
    if(!stack.length)return;
    history.current[to].push(note);
    onChange(stack.pop());setMessage("");
  }
  function insert(prefix,suffix="",placeholder="",block=false){
    const el=input.current;
    let a=el.selectionStart,b=el.selectionEnd;
    if(block && a>0)a=note.lastIndexOf("\n",a-1)+1;
    const chosen=note.slice(a,b);
    const inner=suffix ? chosen || placeholder : block?chosen.split("\n").join("\n"+prefix):"";
    const text=note.slice(0,a)+prefix+inner+suffix+note.slice(b);
    if(text.length>5000){setMessage("Для вставки не хватает места.");return;}
    update(text);
    requestAnimationFrame(()=>{
      if(!el.isConnected)return;
      el.focus({preventScroll:true});
      const start=a+prefix.length;
      el.setSelectionRange(suffix?start:start+inner.length,start+inner.length);
    });
  }
  return <div className="note-tools flow">
    <strong>Что хочется запомнить?</strong>
    <div className="chips"><button type="button" aria-pressed={!preview} onClick={()=>setPreview(false)}>Писать</button>
      <button type="button" aria-pressed={preview} onClick={()=>setPreview(true)}>Читать</button></div>
    {preview?<Preview note={note||"Здесь появится твоя запись."}/>:<fieldset disabled={disabled} className="flow">
      <div className="format-bar" role="group" aria-label="Оформление записи" onMouseDown={e=>e.preventDefault()}>
        {formats.map(([marker,Tag,title,label])=><button type="button" key={title} aria-label={title} title={title} onClick={()=>insert(marker,marker,"текст")}><Tag>{label}</Tag></button>)}
        {[["# ","Заголовок","H"],["- ","Список","☷"],["> ","Цитата","❝"]].map(([prefix,title,label])=><button type="button" key={title} aria-label={title} title={title} onClick={()=>insert(prefix,"","",true)}>{label}</button>)}
        <button type="button" title="Отменить" aria-label="Отменить" disabled={!history.current.before.length} onClick={()=>undo("before","after")}>↶</button>
        <button type="button" title="Повторить" aria-label="Повторить" disabled={!history.current.after.length} onClick={()=>undo("after","before")}>↷</button>
      </div>
      <textarea id="journal-note" ref={input} aria-label="Дневниковая запись" rows={8} maxLength={5000} value={note} onChange={e=>update(e.target.value)} placeholder="Запиши мысли или начни с подсказки…"/>
      <small>{note.length} / 5000 Выдели текст и выбери оформление.</small>
      <div className="stickers" aria-label="Стикеры Квалма" onMouseDown={e=>e.preventDefault()}>
        {moods.map(m=><button key={m.id} type="button" style={{background:m.tint}} aria-label={"Стикер "+m.label} onClick={()=>insert("[Квалм:"+m.face+"] ")}><Qualm face={m.face} still/></button>)}
      </div>
      <details><summary>Эмоции</summary><div className="emotion-grid" onMouseDown={e=>e.preventDefault()}>
        {feelings.map(k=><button type="button" key={k} onClick={()=>insert(k)}>{k}</button>)}
      </div></details>
      <details><summary>С чего начать?</summary>
        {prompts.map(p=><button className="choice" type="button" key={p} onClick={()=>insert((note?"\n":"")+"> "+p+"\n")}>{p}</button>)}
      </details>
      {message && <small role="alert">{message}</small>}
      {note && <Preview note={note}/>}
    </fieldset>}
  </div>;
}
