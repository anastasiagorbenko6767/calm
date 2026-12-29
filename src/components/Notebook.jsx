import {failure} from "./Failure";
import {ask} from "../components/Confirm";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faPencil,faImage,faListCheck,faGripVertical,faPlus,faTrashCan,faXmark,faChevronDown,faChevronUp} from "@fortawesome/free-solid-svg-icons";
import {emptySheet,singleSheet} from "../lib/notebook";
import {books} from "../api";
import {useBack} from "./Navigation";
import {Voice,AudioMessage} from "./Voice";
import {Layer,LayerTools,newLayer} from "./Layer";
import PhotoPicker from "./PhotoPicker";
import "../styles/notebook.css";

const fonts=["Georgia","Arial","Courier New","Verdana","Times New Roman","cursive"];
const colors=["#224738","#a43c50","#515690","#bb7527","#507cba","#837454"];
// Rebuild the saved markup using only text formatting. No links, images or handlers from HTML.
function formatted(html){
  const tpl=document.createElement("template");
  tpl.innerHTML=html;
  function clean(node,depth){
    if(node.nodeType===3||depth>32)return document.createTextNode(node.textContent);
    const el=document.createElement(/^(B|STRONG|I|EM|U|S|STRIKE|DEL|BR|DIV|P|SPAN|UL|OL|LI|FONT|BLOCKQUOTE|H[1-4]|SUB|SUP)$/.test(node.tagName)?node.tagName:"span");
    if(node.tagName==="FONT"){
      if(fonts.includes(node.face))el.face=node.face;
      if(/^[1-7]$/.test(node.size))el.size=node.size;
      if(/^#[a-f0-9]{6}$/i.test(node.color))el.color=node.color;
    }
    for(const k of ["color","backgroundColor","textAlign","fontWeight","fontSize","fontStyle","fontFamily","textDecorationLine"]){
      const value=node.style?.[k];
      if(value&&value.length<=50&&!/url|var\(/i.test(value))el.style[k]=value;
    }
    if(["left","center","right"].includes(node.align))el.style.textAlign=node.align;
    for(const child of node.childNodes)el.append(clean(child,depth+1));
    return el;
  }
  return clean(tpl.content,0);
}

function Planner({tasks,set,folded,fold}){
  const count=tasks.filter(t=>t.done).length;
  const list=useRef();
  const task=(i,edit)=>set(tasks.map((t,j)=>i===j?{...t,...edit}:t));
  function add(index){
    if(tasks.length>=200)return;
    const next=tasks.slice();
    next.splice(index,0,{text:"",done:false});
    set(next);
    requestAnimationFrame(()=>list.current?.querySelectorAll("textarea")[index]?.focus());
  }
  useLayoutEffect(()=>{
    for(const field of list.current?.querySelectorAll("textarea")||[]){
      field.style.height="auto";
      field.style.height=field.scrollHeight+"px";
    }
  },[tasks,folded]);
  if(!tasks.length)return null;
  return <section className="tasks" ref={list}>
    <button className="fold-plan" aria-expanded={!folded} onClick={()=>fold(!folded)}>
      <Icon icon={faListCheck}/> Мой план <span>{count} / {tasks.length}</span><Icon icon={folded?faChevronDown:faChevronUp}/>
    </button>
    <progress max={tasks.length} value={count}/>
    {!folded&&<>
      {tasks.map((t,i)=><div key={i}>
        <input type="checkbox" checked={t.done} aria-label={"Готово "+(i+1)} onChange={()=>task(i,{done:!t.done})}/>
        <textarea rows={1} placeholder="Что хочется сделать?" value={t.text} maxLength={500} onChange={e=>task(i,{text:e.target.value})}
          onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();add(i+1);}}}/>
        <button aria-label="Убрать пункт" onClick={()=>set(tasks.filter((_,j)=>i!==j))}><Icon icon={faXmark}/></button>
      </div>)}
      <button disabled={tasks.length>=200} onClick={()=>add(tasks.length)}><Icon icon={faPlus}/> Добавить дело</button>
    </>}
  </section>;
}

function Recording({track,move,remove}){
  const drag=useRef();
  return <div className="voice-slip" style={{left:track.x+"%",top:track.y,transform:"translate(-"+track.x+"%,-50%)"}}>
    <button className="drag-track" aria-label="Переместить голосовое" title="Потяни, чтобы переместить"
      onPointerDown={e=>{
        if(!e.isPrimary)return;
        const el=e.currentTarget.parentElement,box=el.parentElement.getBoundingClientRect();
        drag.current={x:e.clientX,y:e.clientY,track,width:Math.max(1,box.width-el.offsetWidth),height:box.height};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if(!d||!e.isPrimary)return;
        move({x:Math.min(100,Math.max(0,d.track.x+100*(e.clientX-d.x)/d.width)),y:Math.min(d.height-34,Math.max(34,d.track.y+e.clientY-d.y))});
      }} onLostPointerCapture={()=>{drag.current=null;}}
      onKeyDown={e=>{
        if(!["ArrowUp","ArrowDown","ArrowRight","ArrowLeft"].includes(e.key))return;
        e.preventDefault();
        move({x:Math.max(0,Math.min(100,track.x+(e.key==="ArrowLeft"?-5:e.key==="ArrowRight"?5:0))),y:Math.max(34,track.y+(e.key==="ArrowUp"?-12:e.key==="ArrowDown"?12:0))});
      }}><Icon icon={faGripVertical}/></button>
    <AudioMessage source={track.src}/>
    <button aria-label="Удалить голосовое" onClick={async()=>{if(await ask("Убрать голосовое из записи?"))remove();}}><Icon icon={faXmark}/></button>
  </div>;
}

function Paper({data,change,plan}){
  const paper=useRef(),text=useRef(),draw=useRef(),selection=useRef(),line=useRef(),latest=useRef(),current=useRef(),bar=useRef();
  const [mode,setMode]=useState(""),[height,resize]=useState(440),[pen,setPen]=useState("pencil"),[color,setColor]=useState(colors[0]);
  const [selected,select]=useState(0);
  latest.current=change;
  current.current=data;
  // Start just below short text. Leave room for existing media, including rotated photos.
  const position=(radius=44)=>{
    const sheet=paper.current,rect=sheet.getBoundingClientRect();
    const top=Math.max(rect.top,bar.current.getBoundingClientRect().bottom);
    const range=document.createRange();
    range.selectNodeContents(text.current);
    // Leave the prompt and the first line of an empty page clear for typing.
    const end=text.current.textContent.trim()?range.getBoundingClientRect().bottom-rect.top:54;
    const visibleTop=top-rect.top;
    let y=Math.max(visibleTop+radius+14,Math.min(end+radius+18,visibleTop+radius+110));
    const boxes=Array.from(sheet.querySelectorAll(".art-layer>div,.voice-slip"),el=>el.getBoundingClientRect());
    for(const box of boxes.sort((a,b)=>a.top-b.top)){
      if(y+radius+10>box.top-rect.top&&y-radius-10<box.bottom-rect.top)y=box.bottom-rect.top+radius+14;
    }
    requestAnimationFrame(()=>{
      if(!paper.current)return;
      const bottom=paper.current.getBoundingClientRect().top+y+radius+15;
      if(bottom>innerHeight)window.scrollBy(0,bottom-innerHeight);
    });
    return Math.round(y);
  };
  function addTrack(src){
    const tracks=current.current.tracks;
    latest.current({tracks:[...tracks,{src,x:50,y:position(32)}]});
  }
  const art={rows:data.rows,setRows:rows=>latest.current({rows}),selected,select,notebook:true,position};
  useLayoutEffect(()=>{
    text.current.replaceChildren(...formatted(data.html).childNodes);
    const observer=new ResizeObserver(()=>resize(paper.current?.offsetHeight||440));
    observer.observe(paper.current);
    return ()=>observer.disconnect();
  },[]);
  const extent=Math.max(0,...data.rows.map(r=>r.y+(r.src?140:46)*r.scale),...data.tracks.map(t=>t.y+42),data.inkBottom||0);
  const saveText=()=>{remember();change({html:text.current.innerHTML});};
  function remember(){
    const s=window.getSelection();
    if(s.rangeCount&&text.current.contains(s.anchorNode)&&text.current.contains(s.focusNode))selection.current=s.getRangeAt(0).cloneRange();
  }
  function cmd(key,value){
    text.current.focus({preventScroll:true});
    const range=selection.current,s=window.getSelection();
    if(range&&text.current.contains(range.startContainer)){s.removeAllRanges();s.addRange(range);}
    document.execCommand(key,false,value);saveText();
  }
  function mark(e,first){
    if(mode!=="draw"||!e.isPrimary||(!first&&!line.current))return;
    const rect=draw.current.getBoundingClientRect();
    const point=[Math.max(0,Math.min(10000,Math.round((e.clientX-rect.left)*10000/rect.width))),Math.max(0,Math.round(e.clientY-rect.top))].join(",");
    if(first){
      if(data.ink.length>=250000)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      line.current={prior:data.ink,points:point};
    }
    const l=line.current;
    if(l.points.length>499950)return;
    l.points+=" "+point;
    change({inkBottom:Math.max(data.inkBottom||0,Math.round(e.clientY-rect.top)+5),ink:[...l.prior,{points:l.points,pen,color}]});
  }
  return <section className="book-section">
    <div className="book-toolbar" ref={bar} data-keep-clear>
      <div className="bar-rail primary-tools">
        {[["text","Текст"],["draw","Рисунок",faPencil],["art","Фото и стикеры",faImage]].map(([key,title,icon])=>
          <button key={key} aria-label={title} title={title} aria-pressed={mode===key} onClick={()=>setMode(mode===key?"":key)}>{icon?<Icon icon={icon}/>:"Аа"}</button>)}
        <button aria-label="Мой план" title="Мой план" onClick={plan}><Icon icon={faListCheck}/></button>
        <Voice onReady={addTrack} disabled={data.tracks.length>=500}/>
      </div>
      {mode==="text"&&<div className="bar-rail">
        <select aria-label="Шрифт" value="" onChange={e=>cmd("fontName",e.target.value)}><option value="" disabled>Шрифт</option>{fonts.map(f=><option key={f}>{f}</option>)}</select>
        <select aria-label="Размер" value="" onChange={e=>cmd("fontSize",e.target.value)}><option value="" disabled>Аа</option>{[10,13,16,18,24,32,48].map((n,i)=><option key={n} value={i+1}>{n}</option>)}</select>
        {[["bold","Ж"],["italic","К"],["underline","Ч"],["strikeThrough","abc"],["insertUnorderedList","Список"],["insertOrderedList","1. Список"],["justifyLeft","Слева"],["justifyCenter","По центру"],["justifyRight","Справа"],["hiliteColor","Маркер","#ffed9b"],["undo","↶"],["redo","↷"],["removeFormat","Сброс"]].map(([key,label,val])=>
          <button key={key} className={key} onMouseDown={e=>e.preventDefault()} onClick={()=>cmd(key,val)}>{label}</button>)}
      </div>}
      {mode==="draw"&&<div className="bar-rail">
        {[["pencil","Карандаш"],["marker","Маркер"],["chalk","Мелок"]].map(([id,title])=><button key={id} aria-pressed={id===pen} onClick={()=>setPen(id)}>{title}</button>)}
        <button disabled={!data.ink.length} onClick={()=>change({ink:data.ink.slice(0,-1)})}>↶ Отменить</button>
        <button onClick={async()=>{if(await ask("Стереть рисунок?"))change({ink:[],inkBottom:0});}}>Стереть</button>
      </div>}
      {(mode==="text"||mode==="draw")&&<div className="bar-rail swatch-rail">
        {colors.map(c=><button key={c} aria-label={"Цвет "+c} aria-pressed={color===c} style={{background:c}} onMouseDown={e=>e.preventDefault()} onClick={()=>{setColor(c);if(mode==="text")cmd("foreColor",c);}}/>)}
        <small>{mode==="draw"?"Листай за поля":"Цвет текста"}</small>
      </div>}
      {mode==="art"&&<>
        <LayerTools {...art}/>
        {data.rows.length<300&&<PhotoPicker maxSide={860} label="Приклеить фото" onChange={src=>{select(data.rows.length);art.setRows([...data.rows,{...newLayer("snap",src),y:position(140),angle:-4}]);}}/>}
      </>}
    </div>
    {mode==="art"&&data.rows.length>0&&<small>Перетащи фото или стикер в нужное место.</small>}
    <div ref={paper} className="paper" style={{minHeight:extent}}>
      <div ref={text} className="book-text" aria-label="Текст записи" role="textbox" aria-multiline contentEditable={mode!=="draw"} suppressContentEditableWarning
        onInput={saveText} onSelect={remember} onBlur={remember} onDrop={e=>e.preventDefault()}
        onPaste={e=>{e.preventDefault();cmd("insertText",e.clipboardData.getData("text/plain"));}}/>
      <Layer {...art} disabled={mode!=="art"}/>
      <svg ref={draw} className="ink" data-draw={mode==="draw"} viewBox={"0 0 10000 "+height} preserveAspectRatio="none"
        onPointerDown={e=>mark(e,true)} onPointerMove={e=>mark(e,false)} onLostPointerCapture={()=>{line.current=null;}}>
        {data.ink.map((d,i)=><polyline key={i} points={d.points} fill="none" stroke={d.color} vectorEffect="non-scaling-stroke"
          strokeLinecap="round" strokeLinejoin="round" strokeWidth={d.pen==="marker"?17:d.pen==="chalk"?6:2}
          strokeDasharray={d.pen==="chalk"?"1 3":undefined} opacity={d.pen==="marker"?.29:d.pen==="chalk"?.62:1}/>)}
      </svg>
      {data.tracks.map((t,i)=><Recording key={i} track={t}
        move={patch=>change({tracks:data.tracks.map((v,j)=>i===j?{...v,...patch}:v)})}
        remove={()=>change({tracks:data.tracks.filter((_,j)=>i!==j)})}/>)}
    </div>
    {!!data.tracks.length&&<small>Потяни за точки слева, чтобы перенести голосовое.</small>}
  </section>;
}

function Editor({initial,token,close,guard,flush}){
  const [note,update]=useState(initial.note),[status,setStatus]=useState(""),[error,fail]=useState(""),[folded,fold]=useState(false);
  const data=useRef(initial.note),meta=useRef({id:initial.id,revision:initial.revision}),job=useRef(),dirty=useRef(false),timer=useRef();
  const planBox=useRef();
  function patch(changes){
    data.current={...data.current,...changes};update(data.current);dirty.current=true;
    clearTimeout(timer.current);timer.current=setTimeout(()=>save(),1400);
    setStatus("Есть изменения");
  }
  async function save(copy=false){
    clearTimeout(timer.current);
    if(job.current)return job.current;
    if(!dirty.current&&!copy)return true;
    if(copy)meta.current={};
    fail("");setStatus("Сохраняю…");
    job.current=(async()=>{
      try{
        while(dirty.current){
          const snapshot=data.current;
          const fields={...meta.current,note:snapshot};
          if(new Blob([JSON.stringify(fields)]).size>23*1024*1024)throw Error("Запись больше 23 МБ. Удали часть вложений или создай новую заметку.");
          meta.current=await books(token,"save",fields);
          dirty.current=data.current!==snapshot;
        }
        setStatus("Сохранено");
        return true;
      }catch(e){setStatus("");fail(failure(e));return false;}
      finally{queueMicrotask(()=>{job.current=null;});}
    })();
    return job.current;
  }
  async function done(){if(await save())close();}
  useBack(()=>{done();return true;});
  useEffect(()=>{
    const hide=()=>{if(document.hidden)save();};
    document.addEventListener("visibilitychange",hide);
    return ()=>{document.removeEventListener("visibilitychange",hide);clearTimeout(timer.current);if(dirty.current)save();};
  },[]);
  useEffect(()=>{guard.current=flush.current=window.calmSaveNote=save;return ()=>{guard.current=flush.current=null;delete window.calmSaveNote;};});
  const tasks=note.tasks;
  function revealPlan(){
    if(!tasks.length)patch({tasks:[{text:"",done:false}]});
    fold(false);
    requestAnimationFrame(()=>{planBox.current?.scrollIntoView({block:"center"});planBox.current?.querySelector("textarea")?.focus({preventScroll:true});});
  }
  return <div className="notebook writing">
    <div className="book-head"><button onClick={done}>‹ Записи</button><small role="status">{status}</small><button onClick={done}>Готово ✓</button></div>
    {error&&<div role="alert">{error} <button onClick={()=>save(true)}>Сохранить копию</button> <button onClick={async()=>{if(await ask("Закрыть без сохранения изменений?")){dirty.current=false;close();}}}>Закрыть</button></div>}
    <input className="book-title" placeholder="Название заметки" maxLength={150} value={note.title} onChange={e=>patch({title:e.target.value})}/>
    <div ref={planBox}><Planner tasks={tasks} set={tasks=>patch({tasks})} folded={folded} fold={fold}/></div>
    <Paper data={note.pages[0]} plan={revealPlan} change={changes=>patch({pages:[{...data.current.pages[0],...changes}]})}/>
    <div className="book-head"><small>{status}</small>
      <button onClick={done}>Сохранить и закрыть</button></div>
  </div>;
}

export default function Notebook({token,guard,flush}){
  const [list,set]=useState([]),[opened,open]=useState(null),[error,fail]=useState(""),[query,search]=useState("");
  const measure=useRef();
  async function load(){
    try{set(await books(token,"list"));}catch(e){fail(failure(e));}
  }
  useEffect(()=>{load();},[token]);
  async function read(id){
    try{
      const data=await books(token,"get",{id});
      const {pages}=data.note;
      const heights=pages.map(p=>{
        if(p.space==="px")return 0;
        measure.current.replaceChildren(...formatted(p.html).childNodes);
        return measure.current.offsetHeight;
      });
      const merged=singleSheet(pages,heights);
      open({...data,note:{...data.note,paper:"plain",pages:[merged]}});
    }catch(e){fail(failure(e));}
  }
  async function remove(row){
    if(!await ask("Удалить заметку и все её вложения?"))return;
    try{await books(token,"delete",row);load();}catch(e){fail(failure(e));}
  }
  const create=plan=>open({note:{paper:"plain",title:plan?"Мой план":"",pages:[emptySheet()],tasks:plan?[{text:"",done:false}]:[]}});
  if(opened)return <Editor flush={flush} initial={opened} token={token} guard={guard} close={()=>{open(null);load();}}/>;
  const filtered=list.filter(n=>n.title.toLowerCase().includes(query.toLowerCase()));
  return <section className="notebook library">
    <div className="book-head"><h2>Записи</h2><button onClick={()=>create(true)}><Icon icon={faListCheck}/> План</button><button onClick={()=>create(false)}>＋ Создать</button></div>
    {error&&<p role="alert">{error}</p>}
    {!!list.length&&<input placeholder="Найти по названию" value={query} onChange={e=>search(e.target.value)}/>}
    {!list.length?<p>Начни с пары строк, запиши голос или составь план. Всё сохранится автоматически.</p>:!filtered.length&&<p>Записей с таким названием нет.</p>}
    {filtered.map(n=><div key={n.id} className="note-row">
      <button onClick={()=>read(n.id)}><strong>{!!n.tasks&&<Icon icon={faListCheck}/>} {n.title||"Без названия"}</strong><small>{new Date(n.updated).toLocaleString("ru-RU")}</small></button>
      <button onClick={()=>remove(n)} aria-label="Удалить заметку"><Icon icon={faTrashCan}/></button>
    </div>)}
    <div ref={measure} className="measure-page" aria-hidden="true"/>
  </section>;
}
