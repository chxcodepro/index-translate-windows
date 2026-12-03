import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, vi } from "vite-plus/test";

const login = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
}));
const paths = vi.hoisted(() => ({ userData: "" }));
vi.mock("electron", () => ({
  app: {
    isPackaged: true,
    getLoginItemSettings: login.read,
    setLoginItemSettings: login.write,
    getPath: () => paths.userData,
  },
}));

import { loadRelay, startupEnabled } from "./settings.ts";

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

test("channel settings an earlier version saved that no longer validate start with the defaults", () => {
  paths.userData = mkdtempSync(path.join(tmpdir(), "index-translate-settings-"));
  try {
    writeFileSync(
      path.join(paths.userData, "channels.json"),
      JSON.stringify({
        channel: "doubao-volcengine",
        model: "Index-Translate-9B",
        fallback: false,
      }),
    );
    expect(loadRelay()).toEqual({
      channel: "bilibili",
      model: "Index-Translate-35B-A3B",
      fallback: true,
    });
  } finally {
    rmSync(paths.userData, { recursive: true, force: true });
  }
});
