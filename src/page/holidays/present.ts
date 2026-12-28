import { set } from "../../os/state";

const GIFT = 1000;

const BOX = `<svg class="px" viewBox="0 0 16 16" aria-hidden="true">
<path fill="#d3322f" d="M1 5h14v3H1zM2 8h12v7H2z"/>
<path fill="#a3211f" d="M2 8h12v1H2z"/>
<path fill="#facb3c" d="M7 5h2v10H7zM4 1h3v1H4zM9 1h3v1H9zM3 2h2v2H3zM11 2h2v2h-2zM6 2h1v2H6zM9 2h1v2H9zM5 4h6v1H5z"/>
</svg>`;

export function startPresent() {
  const box = document.createElement("button");
  box.className = "present";
  box.type = "button";
  box.title = "a present";
  box.innerHTML = BOX;
  let timer = 0;
  box.onclick = () => {
    set((s) => ({ bread: { ...s.bread, cash: s.bread.cash + GIFT } }));
    const says = document.createElement("p");
    says.className = "present opened";
    says.setAttribute("role", "status");
    says.textContent = "1,000 bread. it's in the Bloombread Terminal, on the desktop.";
    box.replaceWith(says);
    timer = window.setTimeout(() => says.remove(), 9000);
  };
  document.body.append(box);
  return () => {
    clearTimeout(timer);
    document.querySelectorAll(".present").forEach((el) => el.remove());
  };
}
