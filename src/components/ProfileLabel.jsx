import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus,faMinus } from "@fortawesome/free-solid-svg-icons";

export default function ProfileLabel({icon,children}){
  return <summary className="profile-label">
    <span className="function-icon"><FontAwesomeIcon icon={icon}/></span>
    <span>{children}</span>
    <span className="profile-expand" aria-hidden="true">
      <FontAwesomeIcon icon={faPlus}/><FontAwesomeIcon icon={faMinus}/>
    </span>
  </summary>;
}
