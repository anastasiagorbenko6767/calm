import { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPen,faEye,faEyeSlash } from "@fortawesome/free-solid-svg-icons";
import PhotoPicker from "./PhotoPicker";
import { club } from "../api";
import { interests, faces, frames, charms, covers, icons } from "../data/club";
import { moods } from "../data/moods";
import Qualm from "./Qualm";
import { Avatar } from "./ClubUI";

export default function ProfileCard({user,children}) {
  const [current,setCurrent]=useState(null);
  const [draft,setDraft]=useState(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const [look,setLook]=useState(false);
  const edit=useRef(null);
  useEffect(()=>{
    let active=true;
    club(user,"profile").then(data=>{if(active){setDraft(data);setCurrent(data);}})
      .catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[user.id]);
  function patch(changes){setDraft(d=>({...d,...changes}));setSaved(false);setError("");}
  async function save(e) {
    e.preventDefault();
    if(draft.listed&&(!draft.nickname.trim()||!draft.tags.length)){
      setLook(false);setError("Укажи псевдоним и выбери хотя бы один интерес.");return;
    }
    if(current.listed && !draft.listed && !confirm("Скрыть карточку и отменить все знакомства? Чтобы снова читать переписку, понадобится взаимное приветствие."))return;
    setBusy(true);
    try {
      const updated=await club(user,"profile",draft);
      setCurrent(updated); setDraft(updated); setSaved(true);setError("");
      edit.current.open=false;
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  if(!draft)return <p role="status">{error || "Загрузка…"}</p>;
  const tags=draft.tags;
  return <section className="sheet my-card">
    <div className={"portrait-cover cover-"+draft.cover}><Avatar profile={draft}/></div>
    <h2>{draft.nickname || user.name || "Мой Квалм"}</h2>
    <p>{draft.bio || "Добавь пару слов о себе и выбери интересы"}</p>
    <div className="chips">{tags.map(t=><span key={t}>{t}</span>)}</div>
    <p className="profile-visibility"><small><FontAwesomeIcon icon={current.listed?faEye:faEyeSlash}/> {current.listed?"Открытая карточка":"Карточка скрыта"}</small></p>
    {children}
    {saved && <p role="status">Изменения сохранены</p>}
    <details ref={edit} onToggle={e=>{if(!e.currentTarget.open){setDraft(current);setError("");}}}>
      <summary><FontAwesomeIcon icon={faPen}/> Изменить профиль</summary>
      <form onSubmit={save}>
        <fieldset disabled={busy} className="flow">
          <div className="chips"><button type="button" aria-pressed={!look} onClick={()=>setLook(false)}>О себе</button><button type="button" aria-pressed={look} onClick={()=>setLook(true)}>Фото и оформление</button></div>
          <div className="flow step" hidden={look}>
          <label>Псевдоним для знакомств<input maxLength="30" required={draft.listed&&!look} value={draft.nickname} onChange={e=>patch({nickname:e.target.value})}/></label>
          <label>О себе<textarea rows="3" maxLength="240" value={draft.bio} onChange={e=>patch({bio:e.target.value})} placeholder="Чем любишь заниматься?"/></label>
          <b>Интересы · {tags.length} из 5</b>
          <div className="chips">{interests.map(t=><button type="button" key={t} aria-pressed={tags.includes(t)} disabled={tags.length>=5&&!tags.includes(t)}
            onClick={()=>patch({tags:tags.includes(t)?tags.filter(v=>v!==t):[...tags,t]})}>{t}</button>)}</div>
          <label className="opt"><input type="checkbox" checked={draft.listed} onChange={e=>patch({listed:e.target.checked})}/> Показывать меня в знакомствах</label>
          <small>Участники увидят описание, интересы и аватар. Псевдоним открытой карточки виден всем у твоих тестов. При скрытой карточке там будет только номер автора.</small>
          </div>
          {look&&<div className="flow step">
          <b>Фон профиля</b>
          <div className="swatches">{Object.entries(covers).map(([id,name])=><button type="button" key={id} onClick={()=>patch({cover:id})} aria-pressed={draft.cover===id}><span className={"cover-"+id}/>{name}</button>)}</div>
          <b>Аватар</b>
          <div className="chips">{faces.map(face=><button type="button" key={face} aria-label={moods.find(m=>m.face===face)?.label} aria-pressed={!draft.photo && draft.face===face} onClick={()=>patch({face,photo:""})}><Qualm face={face} still/></button>)}</div>
          <PhotoPicker square value={draft.photo} label="Загрузить своё фото" onChange={photo=>patch({photo})}/>
          {[["frame","Рамка",frames],["charm","Украшение",charms]].map(([key,title,items])=><div key={key} className="flow">
            <b>{title}</b><div className="chips">{items.map(([id,label,goal])=>
              <button key={id} type="button" aria-pressed={draft[key]===id} disabled={!draft.unlocked.includes(id)} onClick={()=>patch({[key]:id})}>
                {key==="charm"?icons[id]:<i className={"swatch-frame frame-"+id}/>} {label}{!draft.unlocked.includes(id) && " · 🔒 "+goal}
              </button>)}</div>
          </div>)}
          <div className="look-preview"><Avatar profile={draft}/></div></div>}
          {error && <p role="alert">{error}</p>}
          <div className="actions"><button className="action">Сохранить</button>
            <button type="button" className="soft" onClick={()=>{setDraft(current);setError("");edit.current.open=false;}}>Отмена</button></div>
        </fieldset>
      </form>
    </details>
  </section>;
}
