import {failure} from "./Failure";
import {ask} from "../components/Confirm";
import { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPen,faEye,faEyeSlash,faLock } from "@fortawesome/free-solid-svg-icons";
import GlowDialog from "./GlowDialog";
import PhotoPicker from "./PhotoPicker";
import { club } from "../api";
import { interests, faces, frames, charms, covers, icons, halos } from "../data/club";
import { moods } from "../data/moods";
import Qualm from "./Qualm";
import { Avatar } from "./ClubUI";

const palette={"Луна":"#ffed95","Розовый":"#ff96c6","Лаванда":"#b9a2ff","Лёд":"#78d8ff","Мята":"#76f0ba","Огонь":"#ff9663"};
function GlowPicker({draft,patch}){
  const [custom,setCustom]=useState(false);
  const color=draft.glowColor||palette["Луна"],shape=draft.halo||"orbit";
  return <section className="glow-picker flow" style={{"--glow":color}}>
    <b>Свечение</b>
    <div className="look-rail accessories">
      {Object.entries(halos).map(([id,label])=><button type="button" key={id}
        aria-pressed={id===shape} onClick={()=>patch({halo:id})}>
        <i className={"aura-sample aura-"+id} aria-hidden="true"/>{label}
      </button>)}
    </div>
    {shape!=="none"&&<div className="glow-colors" role="group" aria-label="Цвет свечения">
      {Object.entries(palette).map(([name,value])=><button key={name} type="button"
        style={{"--swatch":value}} aria-label={name} aria-pressed={color.toLowerCase()===value}
        onClick={()=>patch({glowColor:value})}/>)}
      <button type="button" className="custom-glow" aria-label="Свой цвет свечения" aria-haspopup="dialog"
        aria-pressed={!Object.values(palette).includes(color.toLowerCase())} onClick={()=>setCustom(true)}>+</button>
      {custom&&<GlowDialog draft={draft} color={color} onClose={()=>setCustom(false)}
        onApply={glowColor=>{patch({glowColor});setCustom(false);}}/>}
    </div>}
  </section>;
}

export default function ProfileCard({user,children}) {
  const [current,setCurrent]=useState(null);
  const [draft,setDraft]=useState(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const [look,setLook]=useState(false);
  const edit=useRef(null);
  const [locked,hint]=useState(null);
  useEffect(()=>{
    let active=true;
    club(user,"profile").then(data=>{if(active){setDraft(data);setCurrent(data);}})
      .catch(e=>{if(active)setError(failure(e));});
    return ()=>{active=false;};
  },[user.id]);
  function patch(changes){setDraft(d=>({...d,...changes}));setSaved(false);setError("");}
  async function save(e) {
    e.preventDefault();
    if(draft.listed&&(!draft.nickname.trim()||!draft.tags.length)){
      setLook(false);setError("Укажи псевдоним и выбери хотя бы один интерес.");return;
    }
    if(current.listed && !draft.listed && !await ask("Скрыть карточку и отменить приветствия? Личные чаты останутся доступны."))return;
    setBusy(true);
    try {
      const updated=await club(user,"profile",draft);
      setCurrent(updated); setDraft(updated); setSaved(true);setError("");
      edit.current.open=false;
    } catch(e){setError(failure(e));}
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
    <details ref={edit} onToggle={e=>{if(!e.currentTarget.open){setDraft(current);setError("");hint(null);}}}>
      <summary><FontAwesomeIcon icon={faPen}/> Изменить профиль</summary>
      <form onSubmit={save}>
        <fieldset disabled={busy} className="flow">
          <div className="chips"><button type="button" aria-pressed={!look} onClick={()=>setLook(false)}>О себе</button><button type="button" aria-pressed={look} onClick={()=>setLook(true)}>Фото и оформление</button></div>
          <div className="flow step" hidden={look}>
          <label>Псевдоним для знакомств<input maxLength="30" required={draft.listed&&!look} value={draft.nickname} onChange={e=>patch({nickname:e.target.value})}/></label>
          <label>О себе<textarea rows="3" maxLength="240" value={draft.bio} onChange={e=>patch({bio:e.target.value})} placeholder="Чем любишь заниматься?"/></label>
          <b>Интересы {tags.length} из 5</b>
          <div className="chips">{interests.map(t=><button type="button" key={t} aria-pressed={tags.includes(t)} disabled={tags.length>=5&&!tags.includes(t)}
            onClick={()=>patch({tags:tags.includes(t)?tags.filter(v=>v!==t):[...tags,t]})}>{t}</button>)}</div>
          <label className="opt"><input type="checkbox" checked={draft.listed} onChange={e=>patch({listed:e.target.checked})}/> Показывать меня в знакомствах</label>
          <small>Участники увидят описание, интересы и аватар. Псевдоним и аватар открытой карточки будут видны у твоих публикаций и комментариев, а у тестов только псевдоним. При скрытой карточке там будет только номер автора.</small>
          </div>
          {look&&<div className="flow step">
          <b>Фон профиля</b>
          <div className="swatches look-rail">{Object.entries(covers).map(([id,name])=><button type="button" key={id} onClick={()=>patch({cover:id})} aria-pressed={draft.cover===id}><span className={"cover-"+id}/>{name}</button>)}</div>
          <b>Аватар</b>
          <div className="chips look-rail">{faces.map(face=><button type="button" key={face} aria-label={moods.find(m=>m.face===face)?.label} aria-pressed={!draft.photo && draft.face===face} onClick={()=>patch({face,photo:""})}><Qualm face={face} still/></button>)}</div>
          <PhotoPicker square value={draft.photo} label="Загрузить своё фото" onChange={photo=>patch({photo})}/>
          {[["frame","Рамка",frames],["charm","Украшение",charms]].map(([key,title,items])=><div key={key} className="flow">
            <b>{title}</b><div className="look-rail accessories">{items.map(([id,label,goal])=>{
              const blocked=!draft.unlocked.includes(id);
              return <button key={id} type="button" aria-label={label+(blocked?", закрыто":"")} aria-pressed={draft[key]===id}
                className={blocked?"is-locked":""}
                onClick={()=>{hint(blocked&&locked?.id!==id?{key,id,goal,label}:null);if(!blocked)patch({[key]:id});}}>
                <span>{key==="charm"?icons[id]||"∅":<i className={"swatch-frame frame-"+id}/>}</span>
                {blocked?<FontAwesomeIcon icon={faLock}/>:label}
              </button>;
            })}</div>
            {locked?.key===key&&<small className="unlock-tip" role="status"><b>{locked.label}</b> {locked.goal}</small>}
          </div>)}
          <GlowPicker draft={draft} patch={patch}/>
          <div className={"look-preview cover-"+draft.cover}><Avatar profile={draft}/></div></div>}
          {error && <p role="alert">{error}</p>}
          <div className="actions"><button className="action">Сохранить</button>
            <button type="button" className="soft" onClick={()=>{setDraft(current);setError("");edit.current.open=false;}}>Отмена</button></div>
        </fieldset>
      </form>
    </details>
  </section>;
}
