import { render, screen } from "@testing-library/react";
import { App } from "./App";

describe("App shell", () => {
  it("renders title", () => {
    render(<App />);
    expect(screen.getByText("GitCheckCommits")).toBeTruthy();
  });
});
