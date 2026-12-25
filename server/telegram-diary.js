import { moods } from "../src/data/moods.js";

// Handle diary replies before any model calls, including after a bot restart.
export function diaryHandler({link,send,menu,api}) {
  const button=(text,callback_data)=>({text,callback_data});
  return async function handle({query,chatId,user,session,message}){
    const id=user.id;
    const text=message.text?.trim()||"";
    const [action,draft,mood]=(query?.data||"").split(":");
    const command=query?action:text.match(/^\/(\w+)/)?.[1]?.toLowerCase();
    const row=link.get(id);
    const relevant=["link","unlink","today","diary","mood","skip","stopnote"].includes(command);
    const noteReply=message.reply_to_message?.from?.is_bot && message.reply_to_message?.text?.startsWith("Запись в дневник");
    if(!query && noteReply && (!row?.draft || !message.reply_to_message.text.includes(row.draft))){
      await send(chatId,"Это приглашение устарело. Открой /diary заново.",menu);return true;
    }
    if(!relevant && command){
      if(["chat","reset","tests","start"].includes(command))link.resume(id);
      if(row && ["chat","tests","start","help","answer"].includes(command))link.visit(id);
      return false;
    }
    if(!relevant && !row?.draft){
      if(!query && link.guarded(id)){
        await send(chatId,"Это сообщение не сохранено и не отправлено Квалму. Для новой записи выбери /diary, для разговора — /chat.",menu);
        return true;
      }
      if(row && !query)link.visit(id);
      return false;
    }
    if(query)await api("answerCallbackQuery",{callback_query_id:query.id});
    const reply=async (message,rows=menu)=>{await send(chatId,message,rows);return true;};
    if(command==="link"){
      if(row)return reply("Этот Telegram уже подключён к Calm. Отключить его можно через /unlink.");
      const code=link.issue(id);
      return reply("Код на 5 минут для твоего профиля Calm\n\n"+code+"\n\nВ приложении открой Профиль → Telegram. Вводи PIN только в приложении. Никому не передавай этот код.");
    }
    if(!row)return reply("Сначала свяжи аккаунт с Calm через /link.");
    if(command==="unlink"){
      link.unlink(row.account_id);session.history=[];session.quiz=null;
      return reply("Связь с Calm отключена.");
    }
    if(command==="today")return reply("Сегодняшний визит засчитан. Дней подряд: "+link.visit(id)+".");
    if(command==="diary"){
      link.visit(id);
      session.quiz=null;
      const key=link.start(id);
      const opts=moods.map(m=>button(m.label,"mood:"+key+":"+m.id));
      return reply("Как прошёл день? Выбери настроение. При сохранении оно заменит сегодняшнюю отметку. Текст останется в Telegram и дополнит запись в Calm.",[opts.slice(0,2),opts.slice(2,4),opts.slice(4),[button("Отмена","stopnote:"+key)]]);
    }
    const expired=()=>reply("Эта запись уже закрыта. Начни заново через /diary.");
    if(!row.draft || row.until<=Date.now() || (query && row.draft!==draft))return expired();
    if(command==="stopnote"){link.cancel(id);return reply("Запись отменена.");}
    if(command==="mood"){
      if(!link.choose(id,draft,mood))return expired();
      return reply("Запись в дневник · "+draft+"\nНапиши заметку одним сообщением в течение 10 минут. Она не попадёт в чат с ИИ. Можно сохранить только настроение.",[[button("Только настроение","skip:"+draft)],[button("Отмена","stopnote:"+draft)]]);
    }
    if(!row.mood || (!text && command!=="skip"))return reply("Выбери настроение в /diary или вернись в /chat.");
    const result=link.save(id,row.draft,command==="skip"?"":text);
    if(result==="long")return reply("В записи будет больше 5000 символов. Сократи текст или сохрани только настроение.",[[button("Только настроение","skip:"+row.draft)]]);
    if(result!=="saved")return expired();
    return reply("Готово! Отметка сохранена в дневнике Calm. Вернуться к разговору с Квалмом можно через /chat.");
  };
}
