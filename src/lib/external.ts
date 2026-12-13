import { openUrl } from "@tauri-apps/plugin-opener";
import { isTauri } from "./ollama";

/** Links inside model replies open in the system browser, never inside the app window. */
export function openExternal(href: string) {
  if (!/^https?:\/\//i.test(href)) return;
  if (isTauri) void openUrl(href);
  else window.open(href, "_blank", "noopener");
}
