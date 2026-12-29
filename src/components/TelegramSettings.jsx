import {failure} from "./Failure";
import { useState,useEffect } from "react";
import ProfileLabel from "./ProfileLabel";
import { faPaperPlane } from "@fortawesome/free-solid-svg-icons";
import { Link } from "react-router-dom";
import { journalStatus,telegramStatus,connectTelegram,disconnectTelegram } from "../api";

export default function TelegramSettings({user}){
  const [code,setCode]=useState("");
  const [pin,setPin]=useState("");
  const [link,setLink]=useState(null);
  const [configured,setConfigured]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(!open){setPin("");setCode("");return;}
    let active=true;
    setBusy(true);setError("");
    Promise.all([journalStatus(),telegramStatus()]).then(([a,b])=>{
      if(active){setLink(b.link);setConfigured(a.configured);}
    }).catch(e=>{if(active)setError(failure(e));}).finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[open]);
  async function submit(e){
    e.preventDefault();
    setBusy(true);setPin("");setError("");
    try{
      if(link)await disconnectTelegram(user.id);
      else await connectTelegram(code.trim(),pin);
      setCode("");
      setLink((await telegramStatus()).link);
    }catch(e){setError(failure(e));}
    finally{setBusy(false);}
  }
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <ProfileLabel icon={faPaperPlane}>Связь с Telegram</ProfileLabel>
    <a className="tg-bot-link" href="https://t.me/Kvalm_bot" target="_blank" rel="noopener noreferrer"><b>Квалм</b><span>@Kvalm_bot ↗</span></a>
    <form className="flow" onSubmit={submit}>
      {link?<><strong>Подключено {link.zone}</strong>
        <p>В личном чате с ботом отправь /diary для настроения и заметки, /today для серии. Отключить связь можно и через /unlink.</p>
        <button className="soft" disabled={busy}>Отключить Telegram</button></>:configured?<>
        <p>Отправь /link в личный чат с ботом Квалма. Вставь свой код в течение 5 минут. PIN вводи только здесь.</p>
        <label>Одноразовый код<input required value={code} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={e=>setCode(e.target.value)}/></label>
        <label>PIN дневника<input type="password" autoComplete="off" inputMode="numeric" pattern="[0-9]{4}" required maxLength={4} value={pin} onChange={e=>setPin(e.target.value)}/></label>
        <button className="action" disabled={busy}>Связать аккаунты</button>
      </>:!busy&&!error&&<Link to="/journal">Сначала задай PIN в дневнике →</Link>}
      <small>Бот сможет дополнять запись за сегодня и менять настроение. Читать дневник через бота нельзя. Отправленные сообщения останутся в Telegram.</small>
      {busy&&<small>Проверяем связь…</small>}
      {error&&<p role="alert">{error}</p>}
    </form>
  </details>;
}
