// @vitest-environment jsdom
import { expect, test } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useUI, Money, Amount, Form } from "../src/ui";
test("masking covers balances and editing fields", () => {
  useUI.setState({ hidden: true });
  render(
    <>
      <Money n={2000000} c="IDR" />
      <Amount c="IDR" n={123} />
    </>,
  );
  expect(screen.queryByText("Rp 2.000.000")).toBeNull();
  expect(screen.getByLabelText("Amount (IDR)").getAttribute("type")).toBe(
    "password",
  );
});
test("invalid submissions surface an accessible error", async () => {
  render(
    <Form
      submit={() => {
        throw Error("Check wallet");
      }}
    />,
  );
  fireEvent.click(screen.getByText("Save"));
  expect((await screen.findByRole("alert")).textContent).toBe("Check wallet");
});
