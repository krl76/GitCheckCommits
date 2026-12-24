import { act, renderHook, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTransientFlag } from "../../utils/useTransientFlag";
import { InlineError } from "./InlineError";

describe("InlineError", () => {
  it("announces itself and can be referenced from the control", () => {
    render(<InlineError id="url-error">Repository not found</InlineError>);
    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("id")).toBe("url-error");
    expect(alert.textContent).toContain("Repository not found");
    // the icon is decoration only
    expect(alert.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("useTransientFlag", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays on for the duration and then clears itself", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useTransientFlag(900));
    expect(result.current[0]).toBe(false);

    act(() => {
      result.current[1]();
    });
    expect(result.current[0]).toBe(true);

    act(() => {
      vi.advanceTimersByTime(899);
    });
    expect(result.current[0]).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current[0]).toBe(false);
  });
});
