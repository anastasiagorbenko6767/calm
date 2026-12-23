import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { club } from "../api";
import { interests, faces, frames, charms } from "../data/club";
import { moods } from "../data/moods";
import Qualm from "./Qualm";
import { Avatar, Feedback } from "./ClubUI";

async function resize(file) {
  if (!file.type.startsWith("image/") || file.size>12000000) throw Error("Выбери фото размером до 12 МБ.");
  const img = await createImageBitmap(file);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=144;
  const side=Math.min(img.width,img.height);
  canvas.getContext("2d").drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,144,144);
  img.close();
  return canvas.toDataURL("image/jpeg",.76);
}

export default function ProfileCard({user}) {
  const [current,setCurrent]=useState(null);
  const [draft,setDraft]=useState(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const edit=useRef(null);
  useEffect(()=>{
    let active=true;
    club(user,"profile").then(data=>{if(active){setDraft(data);setCurrent(data);}})
      .catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[user.id]);
  function patch(changes){setDraft({...draft,...changes});setSaved(false);setError("");}
  async function upload(e) {
    const file=e.target.files[0];
    e.target.value="";
    if(!file)return;
    setBusy(true);
    try {patch({photo:await resize(file)});}
    catch {setError("Не удалось открыть фото. Попробуй JPEG или PNG до 12 МБ.");}
    finally {setBusy(false);}
  }
  async function save(e) {
    e.preventDefault();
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
    <div className="portrait-cover"><Avatar profile={draft}/></div>
    <h2>{draft.nickname || user.name || "Мой Квалм"}</h2>
    <p>{draft.bio}</p>
    <div className="chips">{tags.map(t=><span key={t}>{t}</span>)}</div>
    <p><small>{current.listed?"Карточка видна в «Знакомствах»":"Карточка скрыта от других"}</small></p>
    {saved && <p role="status">Изменения сохранены</p>}
    <details ref={edit}>
      <summary>Изменить карточку и аватар</summary>
      <form onSubmit={save}>
        <fieldset disabled={busy} className="flow">
          <label>Псевдоним для знакомств<input maxLength="30" required={draft.listed} value={draft.nickname} onChange={e=>patch({nickname:e.target.value})}/></label>
          <label>О себе<textarea rows="3" maxLength="240" value={draft.bio} onChange={e=>patch({bio:e.target.value})} placeholder="Чем любишь заниматься?"/></label>
          <b>Интересы · {tags.length} из 5</b>
          <div className="chips">{interests.map(t=><button type="button" key={t} aria-pressed={tags.includes(t)} disabled={tags.length>=5&&!tags.includes(t)}
            onClick={()=>patch({tags:tags.includes(t)?tags.filter(v=>v!==t):[...tags,t]})}>{t}</button>)}</div>
          <b>Аватар</b>
          <div className="chips">{faces.map((face,i)=><button type="button" key={face} aria-label={moods[i].label} aria-pressed={!draft.photo && draft.face===face} onClick={()=>patch({face,photo:""})}><Qualm face={face} still/></button>)}</div>
          <label>Или загрузить своё фото<input type="file" accept="image/*" onChange={upload}/></label>
          {[["frame","Рамка",frames],["charm","Украшение",charms]].map(([key,title,items])=><div key={key} className="flow">
            <b>{title}</b><div className="chips">{items.map(([id,label,goal])=>
              <button key={id} type="button" aria-pressed={draft[key]===id} disabled={!draft.unlocked.includes(id)} onClick={()=>patch({[key]:id})}>
                {label}{!draft.unlocked.includes(id) && " · 🔒 "+goal}
              </button>)}</div>
          </div>)}
          <div className="look-preview"><Avatar profile={draft}/></div>
          <label className="opt"><input type="checkbox" checked={draft.listed} onChange={e=>patch({listed:e.target.checked})}/> Показывать меня в знакомствах</label>
          <small>Участники увидят псевдоним, описание, интересы и аватар. Личные тесты, почта, дневник и диалоги с Квалмом останутся закрытыми.</small>
          {error && <p role="alert">{error}</p>}
          <div className="actions"><button className="action">Сохранить</button>
            <button type="button" className="soft" onClick={()=>{setDraft(current);setError("");edit.current.open=false;}}>Отмена</button></div>
        </fieldset>
      </form>
    </details>
    <div className="actions"><Link to="/people">Знакомства →</Link><Link to="/play">Получить корону →</Link></div>
    <Feedback/>
    {user.admin && <Link className="action" to="/admin">Управление форумом и отзывы</Link>}
  </section>;
}
