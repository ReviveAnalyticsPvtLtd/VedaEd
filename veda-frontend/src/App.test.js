import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";

jest.mock("./access/AuthProvider", () => ({
  useAuth: () => ({
    authReady: true,
    user: null,
    role: null,
    refreshSession: jest.fn(),
    logout: jest.fn(),
  }),
}));

test("renders restricted access route and assistant trigger", () => {
  render(
    <MemoryRouter initialEntries={["/unauthorized"]}>
      <App />
    </MemoryRouter>
  );

  expect(screen.getByText(/access restricted/i)).toBeInTheDocument();
  expect(screen.getByTitle(/open veda assistant/i)).toBeInTheDocument();
});
