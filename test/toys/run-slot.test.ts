// @vitest-environment jsdom
// RunSlot (src/toys/kit/RunSlot.tsx): a toy's face shows with a Run button;
// its live code is fetched only on hover or focus of that button, and mounted
// only on the click. If loading fails, the face stays.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunSlot, type LivePart } from "@/toys/kit/RunSlot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class NoResize {
  observe() {}
  disconnect() {}
  unobserve() {}
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const Live = () => createElement("p", null, "live");
const face = createElement("p", null, "face");

function render(load: () => Promise<LivePart>) {
  act(() => root.render(createElement(RunSlot, { label: "Ripple tank", load, face })));
  return host.querySelector("button") as HTMLButtonElement;
}

describe("RunSlot", () => {
  it("shows the face and a Run button, and loads nothing by itself", () => {
    const load = vi.fn(() => Promise.resolve({ default: Live }));
    const button = render(load);
    expect(host.textContent).toContain("face");
    expect(button.getAttribute("aria-label")).toBe("Run Ripple tank");
    expect(load).not.toHaveBeenCalled();
  });

  it("fetches the live part on hover or focus, once", () => {
    const load = vi.fn(() => Promise.resolve({ default: Live }));
    const button = render(load);
    act(() => button.dispatchEvent(new Event("pointerover", { bubbles: true })));
    act(() => button.focus());
    expect(load).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("face");
  });

  it("mounts the live part on the click, and the button goes", async () => {
    const load = vi.fn(() => Promise.resolve({ default: Live }));
    const button = render(load);
    await act(async () => button.click());
    expect(host.textContent).toBe("live");
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector(".run-slot")?.getAttribute("data-live")).toBe("live");
  });

  it("keeps the face when loading fails", async () => {
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    const button = render(load);
    await act(async () => button.click());
    expect(host.textContent).toContain("face");
    expect(host.querySelector("button")?.textContent).toBe("Could not start");
  });
});
