import type { DesktopApi } from "@windows-app/electron";

declare global {
  interface Window {
    desktop?: DesktopApi;
  }
}
