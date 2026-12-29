import {createRoot} from "react-dom/client";
import Qualm from "./Qualm";

const verbs=["Удалить","Убрать","Стереть","Выйти","Скрыть","Заблокировать","Опубликовать","Закрыть","Переключиться"];
let active;

export function dismissQuestion(){
  active?.(false);
}

// Use the browser's modal focus management, including over a story or chat sheet.
export function ask(message, label, validation=false){
  if(active)return Promise.resolve(false);
  const action=label||verbs.find(word=>message.startsWith(word))||verbs.find(word=>message.includes(word+"?"))||"Продолжить";
  const destructive=/^(Удалить|Убрать|Не сохранять|Стереть|Заблокировать|Выйти|Закрыть|Скрыть)/.test(action);
  const dialog=document.createElement("dialog");
  dialog.className="calm-confirm";
  dialog.setAttribute("aria-labelledby","calm-question");
  dialog.setAttribute("role","alertdialog");
  document.body.append(dialog);
  const root=createRoot(dialog);
  return new Promise(resolve=>{
    function finish(answer){
      if(active!==finish)return;
      active=null;
      dialog.close();
      dialog.remove();
      queueMicrotask(()=>root.unmount());
      resolve(answer);
    }
    active=finish;
    dialog.oncancel=e=>{e.preventDefault();finish(false);};
    dialog.onclose=()=>finish(false);
    dialog.onclick=e=>{if(e.target===dialog)finish(false);};
    dialog.onkeydown=e=>{if(e.key==="Escape")e.stopPropagation();};
    root.render(<div className="calm-question">
      <div className="calm-mark" aria-hidden="true"><Qualm face={destructive?"meh":"good"} flower/></div>
      <p id="calm-question">{message}</p>
      <div className="calm-answers">
        {!validation&&<button type="button" autoFocus onClick={()=>finish(false)}>Отмена</button>}
        <button type="button" autoFocus={validation} className={destructive?"danger":"yes"} onClick={()=>finish(true)}>{action}</button>
      </div>
    </div>);
    dialog.showModal();
  });
}

document.addEventListener("invalid",event=>{
  const field=event.target;
  if(!field.validity)return;
  event.preventDefault();
  if(active)return;
  const title=field.labels?.[0]?.innerText?.trim().slice(0,55)||field.getAttribute("aria-label")||field.placeholder;
  const v=field.validity;
  const hint=v.valueMissing?"Заполни это поле.":v.typeMismatch&&field.type==="email"?"Проверь адрес почты.":v.tooShort?
    "Нужно хотя бы "+field.minLength+" символов.":v.patternMismatch?"Проверь формат ввода.":field.validationMessage;
  ask((title?title+"\n":"")+hint,"Понятно",true).then(()=>{if(field.isConnected)field.focus();});
},true);
