import { calm } from "../../page/holidays/pixels";
import { set } from "../state";

export const canFall = () => !!document.createElement("canvas").getContext("webgl2");

/** whatever started it has to be done drawing before the picture is taken */
export const letGo = () => void setTimeout(() => set({ overlay: "singularity" }), 80);

/** from the desktop, where there's no terminal to ask in */
export const fall = () => (canFall() && !calm() ? letGo() : set({ overlay: "fall" }));
