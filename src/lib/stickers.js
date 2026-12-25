import { moods } from "../data/moods.js";

// A sticker is one complete message. Older clients can still show its description.
export const stickerText=mood=>"Квалм · "+mood.label+" 🐸";
const stickers=new Map(moods.map(mood=>[stickerText(mood),mood]));
export const asSticker=body=>stickers.get(body);
export const messagePreview=body=>stickers.has(body)?"Стикер · "+stickers.get(body).label:body;
