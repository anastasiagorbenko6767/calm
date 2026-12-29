import Qualm from "./Qualm";

// Keep useful validation text, never expose browser, network or server diagnostics.
export function failure(error){
  const msg=error?.message;
  if(typeof msg==="string"&&/[а-яё]/i.test(msg)&&!/(?:Ошибка \d+|Сервер вернул страницу|\b(?:TypeError|SyntaxError|Error|failed|fetch|ECONN|Unexpected|HTML|JSON)\b)/i.test(msg))return msg;
  return <span className="calm-failure" role="alert"><Qualm face="angry" still/><span>Кваа, ошибка. Обнови страницу</span></span>;
}
