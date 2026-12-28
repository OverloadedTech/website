import { get, kioskOn } from "../os/state";

let page = document.title;

// the desktop, the duck fight and the rest aren't pages, so they only get the name
export function title(next = page) {
  page = next;
  document.title = kioskOn() && !get().overlay ? page : "Luca Zani";
}
