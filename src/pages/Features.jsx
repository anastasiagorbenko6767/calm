import PsychologyArticle from "../components/PsychologyArticle";
import { features } from "../data/psychology";

export default function Features() {
  return <PsychologyArticle title="Особенности психологии" lead="Как учёные исследуют мысли, чувства и поведение человека, и как понимать результаты психологических исследований." sections={features} />;
}
