import { get } from "../os/state";

/** the visitor's clock, unless they changed it with `date` in the terminal */
export const today = () => new Date(Date.now() + get().shift);
