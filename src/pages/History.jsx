import PsychologyArticle from "../components/PsychologyArticle";
import { history } from "../data/psychology";

export default function History() {
  return <PsychologyArticle title="История психологии" lead="Как представления о психике превращались в научные исследования и современные подходы." sections={history} />;
}
