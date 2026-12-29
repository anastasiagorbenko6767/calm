import {failure} from "./Failure";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {useNavigate} from "react-router-dom";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faXmark,faPlus,faTrashCan,faCircleCheck,faRightFromBracket} from "@fortawesome/free-solid-svg-icons";
import {useAuth} from "../auth";
import {deviceAccounts,logout} from "../api";
import {Avatar} from "./ClubUI";
import {ask} from "./Confirm";
import {useAppLocked} from "./AppGate";
import {restoreAlerts} from "./Alerts";

export default function Accounts({onClose}){
  const {user,setUser}=useAuth();
  const go=useNavigate(),ref=useRef(null),locked=useAppLocked();
  const [rows,setRows]=useState(null),[error,fail]=useState(""),[busy,setBusy]=useState(false);
  useLayoutEffect(()=>{
    if(locked)return;
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[locked]);
  useEffect(()=>{
    let active=true;
    deviceAccounts("list",user).then(({accounts})=>{
      if(active)setRows(accounts.sort((a,b)=>Number(b.id===user?.id)-Number(a.id===user?.id)));
    }).catch(e=>{if(active)fail(failure(e));});
    return ()=>{active=false;};
  },[user?.id]);

  async function act(action,row){
    if(busy)return;
    setBusy(true);fail("");
    try{
      if(action==="remove"){
        if(!await ask("Убрать «"+(row.name||row.mail)+"» с этого устройства? Профиль и записи сохранятся."))return;
        await deviceAccounts("remove",user,row.id);
        setRows(rows.filter(r=>r.id!==row.id));return;
      }
      if(action==="logout"&&!await ask("Выйти из аккаунта на этом устройстве? Для следующего входа понадобится пароль."))return;
      if(window.calmSaveNote&&!(await window.calmSaveNote()))return;
      if(action==="add"){onClose();go("/login?add=1");return;}
      if(action==="logout"){
        await logout();onClose();setUser(null);go("/login",{replace:true});return;
      }
      const result=await deviceAccounts("switch",user,row.id);
      onClose();setUser(result.user);go("/",{replace:true});
      if(result.restoreAlerts)restoreAlerts(result.user).catch(()=>ask("Проверь уведомления в настройках профиля. Автоматически включить их не удалось.","Понятно",true));
    }catch(e){fail(failure(e));}
    finally{setBusy(false);}
  }
  const close=()=>{if(!busy)onClose();};
  return createPortal(<dialog ref={ref} className="account-sheet" aria-labelledby="accounts-title"
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===ref.current)close();}}>
    <div className="account-list">
      <div className="accounts-top"><h2 id="accounts-title">Мои аккаунты</h2>
        <button aria-label="Закрыть" onClick={close}><Icon icon={faXmark}/></button></div>
      {!rows&&!error&&<p role="status">Открываем список…</p>}
      {rows?.length===0&&<p>На устройстве пока нет сохранённых аккаунтов.</p>}
      {rows?.map(row=>{
        const current=user?.id===row.id;
        return <div key={row.id} className={"device-row"+(current?" active":"")}>
          <button className="account-pick" disabled={busy||current} onClick={()=>act("switch",row)}>
            <Avatar profile={row}/><span><b>{row.name||"Участник"}</b><small>{row.mail}</small></span>
            {current&&<Icon icon={faCircleCheck} title="Сейчас открыт"/>}
          </button>
          <button className="forget-account" aria-label={(current?"Выйти из аккаунта ":"Убрать с устройства ")+(row.name||row.mail)}
            disabled={busy} onClick={()=>act(current?"logout":"remove",row)}>
            <Icon icon={current?faRightFromBracket:faTrashCan}/>
          </button>
        </div>;
      })}
      {error&&<p role="alert">{error}</p>}
      <button className="account-add" disabled={busy} onClick={()=>act("add")}><Icon icon={faPlus}/> Добавить аккаунт</button>
      <p>На этом устройстве можно переключаться без пароля. Чтобы убрать аккаунт из списка, нажми на значок справа.</p>
    </div>
  </dialog>,document.body);
}
