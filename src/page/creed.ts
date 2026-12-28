import { get } from "../os/state";

// the footer line for making it to the desktop and back. it only exists on the page once you've
// earned it, and it's btoa()'d so searching the source doesn't spoil it either
const LINE =
  "Um9zZXMgYXJlIHJlZCwgdmlvbGV0cyBhcmUgYmx1ZSwgTWNBZmVlIGRpZG4ndCBraWxsIGhpbXNlbGYsIGFuZCBuZWl0aGVyIHNob3VsZCB5b3Uu";

export function creed() {
  const footer = document.querySelector("#site footer");
  const shown = footer?.querySelector(".creed");
  if (!get().cycled) {
    shown?.remove();
  } else if (footer && !shown) {
    const p = document.createElement("p");
    p.className = "creed";
    p.textContent = atob(LINE);
    footer.append(p);
  }
}
