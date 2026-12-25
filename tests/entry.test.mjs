import { test } from "node:test";
import assert from "node:assert/strict";
import { pinEnabled,verifyPin,setPin } from "../src/lib/appPin.js";
import { asSticker,messagePreview,stickerText } from "../src/lib/stickers.js";
import { moods } from "../src/data/moods.js";

function memory(){
  const data=new Map();
  return {
    getItem:key=>data.get(key)??null,
    setItem:(key,value)=>data.set(key,value),
    removeItem:key=>data.delete(key),
    values:()=>Array.from(data.values())
  };
}

test("Device PIN is optional, local, salted and requires confirmation for changes",async ()=>{
  const device=memory(),other=memory();
  assert.equal(pinEnabled(device),false);
  await assert.rejects(setPin("","1234",device));
  await setPin("","042630",device);
  assert.equal(pinEnabled(device),true);
  assert.equal(pinEnabled(other),false);
  assert(!device.values().join("").includes("042630"));
  await setPin("","042630",other);
  assert.notDeepEqual(device.values(),other.values());
  await assert.rejects(setPin("555555",null,device));
  await verifyPin("042630",device);
  await setPin("042630","464646",device);
  await assert.rejects(verifyPin("042630",device));
  await setPin("464646",null,device);
  assert.equal(pinEnabled(device),false);
});

test("Attempts persist and the pause expires",async t=>{
  const device=memory();
  await setPin("","172635",device);
  const now=Date.now();
  t.mock.method(Date,"now",()=>now);
  for(let i=0;i<5;i++)await assert.rejects(verifyPin("000000",device));
  await assert.rejects(verifyPin("172635",device),/много попыток/);
  Date.now.mock.mockImplementation(()=>now+61000);
  await verifyPin("172635",device);
});

test("Sticker messages retain every mood and do not change unrelated text",()=>{
  for(const mood of moods){
    const message=stickerText(mood);
    assert.deepEqual(asSticker(message),mood);
    assert.equal(messagePreview(message),"Стикер · "+mood.label);
    assert.equal(asSticker(message+" привет"),undefined);
  }
  assert.equal(messagePreview("Привет!"),"Привет!");
});
