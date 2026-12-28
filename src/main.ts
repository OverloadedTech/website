import { mountOs } from "./os";
import { requestTerminal } from "./os/state";
import { countAge } from "./page/age";
import { occasion } from "./page/occasion";
import { creed } from "./page/creed";
import { throwCone } from "./page/cv";
import { watchHolidays } from "./page/holidays";
import { startNav } from "./page/nav";
import { poke, watchPond } from "./page/pond";

// ?embed=1 = inside a kiosk/browser window, no OS in there. going back from a game loses the
// parameter, so being in a frame counts too
const embedded = new URLSearchParams(location.search).has("embed") || self !== top;

function onPage() {
  countAge();
  occasion();
  creed();
  if (embedded) {
    for (const a of document.querySelectorAll<HTMLAnchorElement>("a[href^='http']"))
      a.target = "_blank";
  }
}

document.addEventListener("click", (e) => {
  const el = e.target as Element;
  if (el.closest(".escape")) {
    if (embedded) dispatchEvent(new Event("inception"));
    else requestTerminal();
  } else if (el.closest(".cv")) {
    throwCone(el.closest(".cv")!);
  } else if (el.closest(".poke")) {
    poke(el.closest(".poke")!, embedded);
  }
});

mountOs(document.getElementById("os")!, embedded);
if (!embedded) watchPond();
startNav(onPage);
onPage();
if (!embedded) watchHolidays(occasion);
