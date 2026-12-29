import {useLayoutEffect,useRef} from "react";
import {useAppLocked} from "./AppGate";

const paths={
  add:"M12 7v10M7 12h10M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5Z",
  heart:"M12 21C9.5 19 2 14 2 8.6 2 3 8.5 1 12 6.3 15.5 1 22 3 22 8.6 22 14 14.5 19 12 21Z",
  comment:"M21.5 11.6C21.5 17 17.4 21 12 21a10 10 0 0 1-4.8-1.2L2 21.5l1.7-5.3A9.3 9.3 0 0 1 2.5 11.6C2.5 6.3 6.6 2.5 12 2.5s9.5 3.8 9.5 9.1Z",
  bookmark:"M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5Z",
  refresh:"M20.5 4v5.5H15M20.5 9.5a8.6 8.6 0 1 0-.8 7",
  close:"M6 6l12 12M6 18 18 6",
  expand:"M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6",
  dots:"M4.5 12h.2m7.2 0h.2m7.2 0h.2",
  send:"M2 4l20-2-7.5 20-3-9.5ZM11.5 12.5 22 2",
  back:"M20 12H4m7-7-7 7 7 7",
  pause:"M8 5v14m8-14v14",
  play:"M6 4v16l13-8Z"
};
export function Glyph({name,solid=false}){
  return <svg className="feed-icon" aria-hidden="true" viewBox="0 0 24 24" fill={solid?"currentColor":"none"}
    stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={name==="dots"?3.4:1.9}>
    <path d={paths[name]}/>
  </svg>;
}

// A modal dialog belongs to the browser's top layer. Close it before showing the PIN screen.
export default function FeedLayer({title,onClose,children,variant=""}){
  const dialog=useRef(null),backdrop=useRef(false);
  const locked=useAppLocked();
  useLayoutEffect(()=>{
    const node=dialog.current;
    if(locked)return;
    node.showModal();
    document.body.classList.add("feed-modal-open");
    return ()=>{
      node.close();
      document.body.classList.remove("feed-modal-open");
    };
  },[locked]);
  return <dialog ref={dialog} aria-label={title} className={"feed-modal "+variant}
    onCancel={e=>{
      e.preventDefault();
      const picker=e.currentTarget.querySelector('.sticker-switch[aria-expanded="true"]');
      if(picker)picker.click();else onClose();
    }}
    onPointerDownCapture={e=>{backdrop.current=e.target===dialog.current;}}
    onClick={e=>{if(backdrop.current&&e.target===dialog.current)onClose();}}>
    <div className="feed-layer">
      <div className="layer-top">
        <h2>{title}</h2><button type="button" className="icon-tap" aria-label="Закрыть" onClick={onClose}><Glyph name="close"/></button>
      </div>
      {children}
    </div>
  </dialog>;
}
