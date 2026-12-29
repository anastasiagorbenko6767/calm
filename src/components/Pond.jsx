import {useState} from "react";
import Qualm from "./Qualm";

function Lotus({ x, y, size }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <ellipse rx="48" ry="9" cy="4" fill="#397f68" opacity=".38" />
    <path d="M-11 -1L-44 -4A45 9 0 1 1 -42 3Z" fill="#84b866" />
    <g className="petals">
      <path d="M0 0 Q-24 -20 0 -42 Q24 -20 0 0" fill="#fff1df" />
      {[-1,1].map(s => <g key={s} transform={`scale(${s} 1)`}>
        <path d="M0 0 Q-23 0 -26 -32 Q0 -26 0 0" fill="#ffb5b4" />
        <path d="M0 0 Q-19 6 -37 -17 Q-13 -21 0 0" fill="#f58e9b" />
        <path d="M0 0 Q-12 -8 0 -24 Q12 -6 0 0" fill="#ffdfce" />
      </g>)}
    </g>
  </g>;
}

function Bank({ x, scale }) {
  return <g transform={`translate(${x} 458) scale(${scale} ${Math.abs(scale)})`}>
    <g className="pond-reeds">
      <path d="M5 0Q41 -109 13 -239M29 0Q37 -120 85 -176" stroke="#347762" strokeWidth="5" fill="none" />
      <path d="M19 -197L12 -239M65 -148L85 -181" stroke="#996748" strokeWidth="14" strokeLinecap="round" />
      <path d="M0 0 Q-1 -124 -58 -166 Q4 -150 21 -49 Q9 -158 49 -211 Q28 -55 35 -66 Q65 -151 151 -147 Q58 -101 50 0" fill="#478e69" />
      <path d="M-4 0 Q-20 -132 -109 -140 Q-53 -95 -36 0 M-25 0 Q-5 -114 111 -123 Q41 -82 27 0" fill="#266f5d" />
      <path d="M0 0 Q28 -83 131 -76 Q66 -44 55 0 M0 0 Q-33 -98 -98 -92 Q-44 -44 -46 0" fill="#195748" />
      <path d="M6 0 Q-10 -98 -61 -113 Q-18 -63 -24 0 M16 0 Q41 -58 77 -53 Q38 -20 48 0" fill="#71ad68" />
    </g>
  </g>;
}

// The front flower has two rings of petals hinged at the centre of its pad.
function WaterLily(){
  const [bloom,setBloom]=useState(0);
  return <button type="button" className="water-lily" aria-label="Распустить кувшинку" onClick={()=>setBloom(n=>n+1)}>
    <span key={bloom} className={bloom?"lily-stage blooming":"lily-stage"} aria-hidden="true">
      <span className="lily-pool"/>
      <span className="lily-flower">
        {[8,6].map((number,layer)=>Array.from({length:number},(_,i)=>
          <i className={layer?"lily-inner":"lily-outer"} key={layer+"-"+i}
            style={{"--azimuth":(360*i/number+layer*22.5)+"deg","--lag":(i%3)*45+layer*55+"ms"}}/>
        ))}
        <i className="lily-heart"/>
      </span>
      {bloom>0&&[0,1,2,3,4].map(i=><i className="lily-light" key={i}
        style={{"--wind":(i-2)*19+"px","--lag":(i%3)*140+"ms"}}/>)}
    </span>
  </button>;
}

export default function Pond() {
  return (
    <div className="pond">
      <svg className="pond-scene" viewBox="0 0 700 450" aria-hidden="true">
        <defs>
          <linearGradient id="sky" x2="0" y2="1">
            <stop stopColor="#bde6da" /><stop offset=".52" stopColor="#fff3ca" />
          </linearGradient>
          <linearGradient id="water" x2=".12" y2="1">
            <stop stopColor="#a4dcca" /><stop offset="1" stopColor="#5bb2a5" />
          </linearGradient>
          <linearGradient id="pad" x2=".3" y2="1">
            <stop stopColor="#b2d861" /><stop offset="1" stopColor="#72b350" />
          </linearGradient>
          <radialGradient id="sunlight">
            <stop stopColor="#ffe99e" /><stop offset="1" stopColor="#fff4cc" stopOpacity="0" />
          </radialGradient>
          <path id="pine" d="M0 0L-10 27L-5 25L-16 46L-9 43L-22 69H22L9 43L16 46L5 25L10 27Z" />
        </defs>
        <rect width="700" height="450" fill="url(#sky)" />
        <circle cx="495" cy="111" r="205" fill="url(#sunlight)" />
        <circle cx="495" cy="111" r="62" fill="#fffcda" />
        <g fill="#fffdf0" opacity=".8" className="pond-cloud">
          <path d="M84 101Q84 88 113 88Q141 42 171 81Q216 76 228 101Z" />
          <path d="M438 138Q459 110 489 124Q531 76 562 111Q598 111 604 138Z" />
        </g>
        <path d="M0 184Q161 73 285 165T568 166T712 151V273H0Z" fill="#a5cead" />
        <path d="M0 117Q151 110 275 196T588 156Q631 116 700 109V273H0Z" fill="#7fbea3" />
        <g fill="#61a58a">
          {Array.from({length: 34}, (_, i) => {
            const x = i * 22;
            const y = 219 - Math.pow((x - 340) / 340, 2) * 112 - (i * 43 % 37);
            return <use key={i} href="#pine" transform={`translate(${x} ${y}) scale(${(285-y)/69})`} />;
          })}
          <path d="M0 160Q205 250 370 238T700 150V272H0Z" />
        </g>
        <path d="M700 142Q659 133 638 193Q587 164 549 219Q505 215 456 251H700Z" fill="#498d76" />
        <path d="M0 194Q132 195 262 251H0Z" fill="#498d76" />
        <path fill="url(#water)" d="M0 244H700V450H0Z" />
        <g fill="none" strokeLinecap="round">
          <path d="M0 246H247M491 246H700M572 259H700M0 255H122" stroke="#428376" opacity=".45" strokeWidth="5" />
          <path d="M477 252H561M463 262H512M541 270H566M121 261H180M150 274H201M108 316H153M533 353H589M56 389H138M459 418H514" stroke="#fffeda" opacity=".76" strokeWidth="4" className="pond-glint" />
          <ellipse cx="352" cy="346" rx="208" ry="39" stroke="#dbffe7" strokeWidth="3" opacity=".7" className="pond-ring" />
          <ellipse cx="352" cy="346" rx="183" ry="32" stroke="#398f7c" strokeWidth="3" opacity=".52" />
          <path d="M233 69q11 -4 17 6q2 -12 15 -13M279 89q8 -3 13 5q2 -9 12 -11" stroke="#488271" strokeWidth="3.5" />
        </g>
        <ellipse cx="352" cy="337" rx="165" ry="32" fill="#316f56" />
        <path d="M404 344L472 355A165 34 0 1 1 504 342Z" fill="url(#pad)" stroke="#508e50" strokeWidth="3" />
        <ellipse cx="351" cy="327" rx="103" ry="17" fill="#497638" opacity=".48" />
        <Lotus x={151} y={348} size={.91} /><Lotus x={559} y={293} size={.73} />
        <ellipse cx="504" cy="395" rx="60" ry="12" fill="#498d60" />
        <Bank x={6} scale={.65} /><Bank x={691} scale={-1.08} />
        <g className="dragonfly" transform="translate(192 169)">
          <g transform="rotate(-20)" fill="#fafff4">
            <ellipse cx="-18" rx="20" ry="6" /><ellipse cx="18" rx="20" ry="6" />
            <ellipse cx="-13" cy="10" rx="14" ry="5" /><ellipse cx="13" cy="10" rx="14" ry="5" />
            <rect x="-3" y="-7" width="6" height="35" rx="3" fill="#307565" />
          </g>
        </g>
        {[[143,211],[193,295],[553,201],[591,163],[324,398],[442,77]].map(([x,y],i) =>
          <path key={x} className="pond-spark" style={{animationDelay: -i*.6+"s"}} fill="#fffad5" d={`M${x} ${y}q1 10 9 11q-8 1 -9 11q-1 -10 -9 -11q8 -1 9 -11`} />)}
      </svg>
      <WaterLily/>
      <div className="pond-friend" data-keep-clear><Qualm face="good"/></div>
    </div>
  );
}
