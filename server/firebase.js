import {existsSync} from "node:fs";

export const firebaseEnabled=!!process.env.GOOGLE_APPLICATION_CREDENTIALS &&
  existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS);

let setup;
async function create(){
  const {initializeApp,applicationDefault}=await import("firebase-admin/app");
  const {getMessaging}=await import("firebase-admin/messaging");
  return getMessaging(initializeApp({credential:applicationDefault()},"calm"));
}
// The device always verifies its current session and unread state before displaying anything.
export async function wake(token,discard){
  try{
    setup??=create().catch(error=>{setup=undefined;throw error;});
    const messaging=await setup;
    await messaging.send({token,data:{event:"check"},android:{priority:"high",ttl:3600000,collapseKey:"calm"}});
  }catch(e){
    if(e.code==="messaging/registration-token-not-registered")discard();
    else console.warn("Firebase недоступен. Используется периодическая проверка.",e.code||"setup");
  }
}
