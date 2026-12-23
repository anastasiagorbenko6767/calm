import Qualm from "./Qualm";

export default function MoodFace({ mood, className = "" }) {
  return <Qualm face={mood.face} className={`mood-face ${className}`} />;
}
