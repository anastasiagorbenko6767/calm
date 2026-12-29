import {failure} from "./Failure";
import {faEllipsis as menuIcon,faRotateRight} from "@fortawesome/free-solid-svg-icons";
import {FontAwesomeIcon as MenuIcon} from "@fortawesome/react-fontawesome";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import useTitle from "../hooks/useTitle";
import { icons } from "../data/club";
import Qualm from "./Qualm";
import { club } from "../api";

export function Refresh({label="Обновить",onClick}){
  return <button type="button" className="refresh-icon" aria-label={label} onClick={e=>{
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches)e.currentTarget.querySelector("svg")?.animate?.([{transform:"rotate(0)"},{transform:"rotate(360deg)"}],{duration:420});
    onClick();
  }}><MenuIcon icon={faRotateRight}/></button>;
}

export function Space({title, pageTitle=title, subtitle, children, privatePage=false}) {
  useTitle(pageTitle);
  const {user}=useAuth();
  return <main className="space">
    <Link className="back-home" to="/">← Главная</Link>
    <h1>{title}</h1>
    {subtitle && <p>{subtitle}</p>}
    {privatePage && !user ? <div className="sheet">{user===undefined?"Загрузка…":<Link className="action" to="/login">Войти в профиль</Link>}</div>:children}
  </main>;
}

export function Avatar({profile}) {
  const {photo,face,frame,charm}=profile;
  return <span className={"portrait frame-"+frame+" aura-"+(profile.halo||"orbit")} style={{"--glow":profile.glowColor||"#ffed95"}}>
    {photo ? <img alt="" src={photo}/> : <Qualm face={face}/>}
    <span aria-hidden="true">{icons[charm]}</span>
  </span>;
}

export function Feedback({subject="",inMenu=false}) {
  const {user}=useAuth();
  const [text,setText]=useState("");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  async function send(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await club(user,"feedback",{text:subject ? subject+" "+text : text});
      setText("");
      setStatus("Спасибо! Сообщение отправлено администратору.");
    } catch (e) {setStatus(failure(e));}
    finally {setBusy(false);}
  }
  const form=user ? <form onSubmit={send} className="flow">
      <label>Сообщение администратору
        <textarea required rows="3" maxLength="1300" value={text} placeholder="Пожелание, ошибка или отзыв" onChange={e=>{setText(e.target.value); setStatus("");}}/>
      </label>
      <small>Не публикуется. Не указывай пароли и личные данные.</small>
      <button className="action" disabled={busy || !text.trim()}>Отправить</button>
      {status && <p role="status">{status}</p>}
    </form>:<Link to="/login">Войти и оставить отзыв</Link>;
  if(!subject)return <Space title="Обратная связь" privatePage><section className="sheet">{form}</section></Space>;
  const report=<details className="feedback"><summary>Пожаловаться</summary>{form}</details>;
  return inMenu?report:<details className="more-report"><summary aria-label="Действия"><MenuIcon icon={menuIcon}/></summary>{report}</details>;
}
