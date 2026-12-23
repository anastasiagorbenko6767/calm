import PsychologyArticle from "../components/PsychologyArticle";
import { relevance } from "../data/psychology";

export default function Relevance() {
  return <PsychologyArticle title="Актуальность психологии" lead="Психологическая грамотность в повседневной жизни, учёбе, отношениях и цифровой среде." sections={relevance} />;
}
