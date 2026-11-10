import officePeopleUrl from "../../../../packages/office-scene/src/assets/office-people.png";

const roles = ["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"];
export function OfficePerson({ role, large = false }: { role: string; large?: boolean }) {
  const index = Math.max(0, roles.indexOf(role));
  return <span role="img" aria-label={`${role.toLowerCase().replaceAll("_", " ")} portrait`}
    className={`office-person${large ? " office-person-large" : ""}`}
    style={{ backgroundImage: `url(${officePeopleUrl})`, backgroundPosition: `${index * 100 / 3}% center` }} />;
}
