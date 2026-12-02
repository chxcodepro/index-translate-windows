import { expect, test, vi } from "vite-plus/test";

const login = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
}));
vi.mock("electron", () => ({
  app: {
    isPackaged: true,
    getLoginItemSettings: login.read,
    setLoginItemSettings: login.write,
  },
}));

import { startupEnabled } from "./settings.ts";

test("a named approved login item is on even when the default login-item flag is false", () => {
  login.read.mockReturnValue({
    openAtLogin: false,
    launchItems: [{ name: "IndexTranslateBridge", scope: "user", enabled: true }],
  });
  expect(startupEnabled()).toBe(true);
});

test("a disabled or absent login item is off", () => {
  login.read.mockReturnValue({
    openAtLogin: false,
    launchItems: [{ name: "IndexTranslateBridge", scope: "user", enabled: false }],
  });
  expect(startupEnabled()).toBe(false);
  login.read.mockReturnValue({ openAtLogin: false, launchItems: [] });
  expect(startupEnabled()).toBe(false);
});
