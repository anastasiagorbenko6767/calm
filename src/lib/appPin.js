const key = "calm:app-pin:v1";
const iterations = 600000;
const pinFormat = /^\d{6}$/;

export function pinEnabled(storage=localStorage) {
  return storage.getItem(key) !== null;
}

async function derive(pin,salt) {
  if(!pinFormat.test(pin)) throw Error("Введи шесть цифр.");
  if(!globalThis.crypto?.subtle) throw Error("Для PIN открой приложение или сайт по HTTPS.");
  const secret=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({
    name:"PBKDF2",salt:new Uint8Array(salt),hash:"SHA-256",iterations
  },secret,256);
  return Array.from(new Uint8Array(bits));
}

// This protects the local interface. The server account and the diary have separate credentials.
export async function verifyPin(pin,storage=localStorage) {
  const snapshot=storage.getItem(key);
  const record=JSON.parse(snapshot);
  if(!record || !Array.isArray(record.salt) || record.digest?.length!==32)throw Error("Не удалось прочитать настройки PIN.");
  if(record.until>Date.now())throw Error("Слишком много попыток. Попробуй через "+Math.ceil((record.until-Date.now())/1000)+" сек.");
  const digest=await derive(pin,record.salt);
  if(storage.getItem(key)!==snapshot)throw Error("PIN изменён. Повтори попытку.");
  if(!digest.every((x,i)=>x===record.digest[i])){
    record.attempts++;
    if(record.attempts>=5){
      record.until=Date.now()+60000;
      record.attempts=0;
    }
    storage.setItem(key,JSON.stringify(record));
    throw Error(record.until>Date.now()?"Попробуй ещё раз через минуту.":"Неверный PIN.");
  }
  if(record.until || record.attempts){
    storage.setItem(key,JSON.stringify({...record,attempts:0,until:0}));
  }
}

export async function setPin(oldPin,next,storage=localStorage){
  if(pinEnabled(storage))await verifyPin(oldPin,storage);
  if(next===null){storage.removeItem(key);return;}
  const snapshot=storage.getItem(key);
  const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)));
  const digest=await derive(next,salt);
  if(storage.getItem(key)!==snapshot)throw Error("Настройки изменились. Повтори попытку.");
  storage.setItem(key,JSON.stringify({salt,digest,attempts:0,until:0}));
}

export function watchPin(onChange){
  const observe=e=>{if(e.key===key||e.key===null)onChange(pinEnabled());};
  window.addEventListener("storage",observe);
  return ()=>window.removeEventListener("storage",observe);
}
