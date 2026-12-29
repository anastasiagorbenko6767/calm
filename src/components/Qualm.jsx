import { useId } from "react";
import "../styles/qualm.css";

// Coordinates follow the original frog.png, cropped to the visible outline.
const mouths = {
  angry: "M176 249 Q300 168 421 249",
  amazing: "M162 230 Q298 254 434 230 Q298 364 162 230Z",
  good: "M162 230 Q298 295 434 230",
  okay: "M162 230 H434",
  meh: "M162 230 Q220 211 289 230 T434 230",
  bad: "M162 230 Q298 164 434 230",
  awful: "M162 230 Q298 122 434 230 Q298 213 162 230Z",
};

function Eye({ face, right }) {
  const shut = face === "amazing" || face === "awful";
  return (
    <g transform={right ? "translate(414 128) scale(-1 1)" : "translate(182 128)"}>
      <circle r="44" fill="#506e31" stroke="none" />
      <g className="qualm-eye">
        <circle r="25" fill="white" stroke="none" />
        {shut ? (
          <path d={face === "amazing" ? "M-14 5 Q0 -17 14 5" : "M-12 -10 L12 1 -12 12"} fill="none" strokeWidth="9" />
        ) : (
          <g className="qualm-pupil">
            <circle cx="7" cy={face === "bad" ? 9 : 1} r="12" fill="#405827" stroke="none" />
            <circle cx="4" cy={face === "bad" ? 5 : -3} r="3.6" fill="white" stroke="none" />
          </g>
        )}
        {face === "angry" && <path d="M-25 -22 L27 -4" strokeWidth="14" />}
        {face === "meh" && <path d="M-25 -14 L25 1" strokeWidth="13" />}
        {face === "bad" && <path d="M-24 0 L19 -20" strokeWidth="12" />}
      </g>
      {(face === "awful" || (face === "bad" && right)) &&
        <path className="qualm-tear" d="M5 34 Q-22 70 5 72 Q32 70 5 34Z" fill="#93ddff" stroke="#438cab" strokeWidth="5" />}
    </g>
  );
}

export default function Qualm({ face = "good", className = "", still = false, flower = false }) {
  const id = useId();
  return (
    <svg className={`qualm qualm--${face} ${still ? "is-still" : ""} ${className}`}
      viewBox="64 65 468 465" aria-hidden="true" focusable="false"
      stroke="#506e31" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" fill={`url(#${id})`}>
      <defs>
        <linearGradient id={id} x2=".28" y2="1">
          <stop stopColor="#dbf78b" /><stop offset=".62" stopColor="#c6e878" /><stop offset="1" stopColor="#add365" />
        </linearGradient>
      </defs>
      <g className="qualm-pose">
        {[false, true].map(right => (
          <g key={String(right)} transform={right ? "translate(596 0) scale(-1 1)" : undefined}>
            <g className="qualm-leg">
              <path d="M177 441 C121 438 94 399 94 359 C95 301 176 305 176 361Z" />
              <path d="M94 502 V475 C94 420 176 420 176 475 L149 502Z" fill="#89aa82" />
            </g>
          </g>
        ))}
        <path d="M162 230 Q175 248 175 269 V475 L148 502 H448 L421 475 V269 Q421 248 434 230Z" />
        <path d="M178 235 H418 L411 280 H185Z" fill="#89aa82" stroke="none" />
        <path d="M230 472 V412 C230 328 366 328 366 412 V472 L339 493 H257Z" fill="#b9dfad" stroke="none" />
        <path d="M230 444 Q298 480 366 444 V472 L339 493 H257Z" fill="#95b98c" stroke="none" />
        <path d="M230 325 V475 L257 502" fill="none" />
        <path className="qualm-arm" d="M366 325 V475 L339 502" fill="none" />
        <g className="qualm-head">
          <path d="M162 230 A136 136 0 0 1 434 230 L428 231 Q298 255 168 231Z" stroke="none" />
          <path d="M162 230 A136 136 0 0 1 434 230" fill="none" />
          <path d="M247 127 Q274 113 305 114" fill="none" stroke="#f6ffbe" strokeWidth="12" opacity=".8" />
          {face !== "okay" && <g fill="#f3a888" stroke="none">
            <ellipse cx="208" cy="197" rx="20" ry="11" /><ellipse cx="388" cy="197" rx="20" ry="11" />
          </g>}
          <path d={mouths[face]} fill={face === "amazing" || face === "awful" ? "#693f34" : "none"} strokeWidth="16" />
          {face === "amazing" && <path d="M255 267 Q298 244 341 267 Q298 291 255 267Z" fill="#ffafa6" stroke="none" />}
          <Eye face={face} /><Eye face={face} right />
          {flower && <g transform="translate(353 91)" stroke="none">
            {[0, 60, 120, 180, 240, 300].map(a => <ellipse key={a} transform={`rotate(${a})`} cy="-27" rx="17" ry="25" fill="#fffdf3" />)}
            <circle r="21" fill="#ffbf48" />
          </g>}
        </g>
      </g>
    </svg>
  );
}
