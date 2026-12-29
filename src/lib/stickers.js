import { moods } from "../data/moods.js";

// A sticker is one complete message. Older clients can still show its description.
export const stickerText=mood=>"Квалм \u00b7 "+mood.label+" 🐸";
export const extras=["Обнимаю","Рядом","Чай?","Спасибо","Ура!","Спокойной ночи","Вдох-выдох","Скучаю","Доброе утро","Ты сможешь","Привет","Дай пять"].map((label,i)=>({...moods[i%3],id:"extra"+i,label,icon:["🤗","💞","🍵","🌷","🎉","🌙","🌿","🫶","☀️","⭐","👋","🙌"][i]}));
const stickers=new Map([...moods,...extras].map(mood=>[stickerText(mood),mood]));
export const asSticker=body=>stickers.get(body);
export const messagePreview=body=>stickers.has(body)?"Стикер "+stickers.get(body).label:body;

// The first line is the same readable sticker label used in chats.
// An optional caption stays readable on older versions of Calm.
export const replyStickers=Array.from(stickers.values());
export function splitReply(body){
  const line=body.indexOf("\n");
  const sticker=asSticker(line<0?body:body.slice(0,line));
  return sticker?{sticker,caption:line<0?"":body.slice(line+1)}:{sticker:null,caption:body};
}
export function replyText(sticker,text){
  return [sticker&&stickerText(sticker),text.trim()].filter(Boolean).join("\n");
}
export function replyPreview(body){
  const {sticker,caption}=splitReply(body);
  return [sticker&&"🐸 "+sticker.label,caption].filter(Boolean).join(" ").slice(0,100);
}
