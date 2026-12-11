import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import Login from "./Login";
import StudentParentLogin from "./StudentParentLogin";
import config from "../config";
import { getSetupProgress } from "../services/setupWizardAPI";
import {
  consumeAuthFlashMessage,
  ensureTabOwnership,
  setAuthSession,
} from "../utils/authStorage";

const mockNavigate = jest.fn();

jest.mock("axios", () => ({
  __esModule: true,
  default: {
    post: jest.fn(),
  },
}));

jest.mock(
  "react-router-dom",
  () => ({
    Link: ({ children, to, ...props }) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
    useNavigate: () => mockNavigate,
  }),
  { virtual: true }
);

jest.mock("../services/setupWizardAPI", () => ({
  getSetupProgress: jest.fn(),
}));

jest.mock("../utils/authStorage", () => ({
  consumeAuthFlashMessage: jest.fn(),
  ensureTabOwnership: jest.fn(),
  setAuthSession: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  consumeAuthFlashMessage.mockReturnValue(null);
  ensureTabOwnership.mockResolvedValue(true);
  getSetupProgress.mockResolvedValue({ data: { setupStatus: "completed" } });
});

describe("Admin & Staff Login (/login)", () => {
  test("renders Admin & Staff heading, footer links, and Student/Parent switch link without old toggles", () => {
    render(<Login />);

    expect(screen.getByText("Welcome Back")).toBeInTheDocument();
    expect(screen.getByText("Login to your dashboard")).toBeInTheDocument();
    expect(screen.queryByText(/admin & staff portal/i)).toBeNull();

    // Old toggle buttons must be completely removed
    expect(screen.queryByRole("button", { name: /admin login/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /user login/i })).toBeNull();

    // Footer links
    expect(
      screen.getByRole("button", { name: /forgot password\?/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /front site/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create school account/i })
    ).toBeInTheDocument();

    // Link to Student & Parent login
    expect(screen.getByText(/are you a student or parent\?/i)).toBeInTheDocument();
    const switchLink = screen.getByRole("link", {
      name: /go to student & parent login/i,
    });
    expect(switchLink).toHaveAttribute("href", "/student-parent-login");
  });

  test("displays only administrative/staff roles and excludes Student and Parent", () => {
    render(<Login />);

    fireEvent.click(screen.getByRole("button", { name: /role/i }));

    const expectedRoles = [
      "Super Admin",
      "Admin",
      "Teacher",
      "Accountant",
      "Receptionist",
      "Librarian",
    ];

    expectedRoles.forEach((label) => {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: "Student" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Parent" })).toBeNull();
  });

  test("toggles password visibility and triggers footer navigation buttons", () => {
    render(<Login />);

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(passwordInput).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: /forgot password\?/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/forgot-password");

    fireEvent.click(screen.getByRole("button", { name: /front site/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/");

    fireEvent.click(
      screen.getByRole("button", { name: /create school account/i })
    );
    expect(mockNavigate).toHaveBeenCalledWith("/onboarding/step-1");
  });

  test("submits exact login payload for Admin and redirects to /admin-front", async () => {
    axios.post.mockResolvedValueOnce({
      data: {
        token: "jwt-admin",
        role: "admin",
        schoolEntitlements: { sis: true },
      },
    });

    render(<Login />);

    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "admin@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Admin" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        `${config.API_BASE_URL}/auth/login`,
        {
          email: "admin@school.edu",
          password: "Secret123!",
          role: "admin",
        }
      );
    });

    await waitFor(() => {
      expect(setAuthSession).toHaveBeenCalled();
      expect(ensureTabOwnership).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith("/admin-front");
    });
    expect(JSON.parse(localStorage.getItem("schoolEntitlements"))).toEqual({
      sis: true,
    });
  });

  test("redirects Super Admin to /setup/start when setup is incomplete and dashboard when completed", async () => {
    axios.post.mockResolvedValueOnce({
      data: { token: "jwt-sa", role: "superadmin" },
    });
    getSetupProgress.mockResolvedValueOnce({
      data: { setupStatus: "in_progress" },
    });

    const { unmount } = render(<Login />);
    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "sa@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Super Admin" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/setup/start");
    });

    unmount();
    jest.clearAllMocks();
    ensureTabOwnership.mockResolvedValue(true);
    axios.post.mockResolvedValueOnce({
      data: { token: "jwt-sa-2", role: "superadmin" },
    });
    getSetupProgress.mockResolvedValueOnce({
      data: { setupStatus: "completed" },
    });

    render(<Login />);
    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "sa@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Super Admin" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/superadmin-front/dashboard");
    });
  });

  test("redirects Teacher to /staff-front", async () => {
    axios.post.mockResolvedValueOnce({
      data: { token: "jwt-teacher", role: "teacher" },
    });

    render(<Login />);
    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "teacher@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Teacher" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/staff-front");
    });
  });

  test("displays backend error message when role is incompatible without mutating selected role", async () => {
    axios.post.mockRejectedValueOnce({
      response: {
        data: { message: "The selected role does not match this account." },
      },
    });

    render(<Login />);
    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "student@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Admin" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The selected role does not match this account."
      );
    });
    expect(screen.getByRole("button", { name: "Role" })).toHaveTextContent(
      "Admin"
    );
  });
});

describe("Student & Parent Login (/student-parent-login)", () => {
  test("renders Student & Parent heading, Forgot Password link, and Admin switch link without old toggles", () => {
    render(<StudentParentLogin />);

    expect(screen.getByText("Welcome Back")).toBeInTheDocument();
    expect(screen.getByText("Login to your dashboard")).toBeInTheDocument();
    expect(screen.queryByText(/student & parent portal/i)).toBeNull();

    // Old toggle buttons must not exist
    expect(screen.queryByRole("button", { name: /admin login/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /user login/i })).toBeNull();

    // Forgot Password link exists, Create School Account is absent
    expect(
      screen.getByRole("button", { name: /forgot password\?/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /create school account/i })
    ).toBeNull();

    // Link back to Admin login
    expect(
      screen.getByText(/are you an admin or staff member\?/i)
    ).toBeInTheDocument();
    const switchLink = screen.getByRole("link", {
      name: /go to admin login/i,
    });
    expect(switchLink).toHaveAttribute("href", "/login");
  });

  test("displays only Student and Parent roles and excludes all admin/staff roles", () => {
    render(<StudentParentLogin />);

    fireEvent.click(screen.getByRole("button", { name: /role/i }));

    expect(screen.getByRole("button", { name: "Student" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parent" })).toBeInTheDocument();

    [
      "Super Admin",
      "Admin",
      "Teacher",
      "Accountant",
      "Receptionist",
      "Librarian",
    ].forEach((excludedRole) => {
      expect(screen.queryByRole("button", { name: excludedRole })).toBeNull();
    });
  });

  test("submits exact login payload for Student and redirects to /student-front", async () => {
    axios.post.mockResolvedValueOnce({
      data: { token: "jwt-student", role: "student" },
    });

    render(<StudentParentLogin />);
    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "STD-2026-0001" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Student" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        `${config.API_BASE_URL}/auth/login`,
        {
          email: "STD-2026-0001",
          password: "Secret123!",
          role: "student",
        }
      );
      expect(mockNavigate).toHaveBeenCalledWith("/student-front");
    });
  });

  test("submits exact login payload for Parent and redirects to /parent-front", async () => {
    axios.post.mockResolvedValueOnce({
      data: { token: "jwt-parent", role: "parent" },
    });

    render(<StudentParentLogin />);
    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "PRN-2026-0001" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Parent" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        `${config.API_BASE_URL}/auth/login`,
        {
          email: "PRN-2026-0001",
          password: "Secret123!",
          role: "parent",
        }
      );
      expect(mockNavigate).toHaveBeenCalledWith("/parent-front");
    });
  });

  test("displays consumed auth flash message on mount", () => {
    consumeAuthFlashMessage.mockReturnValueOnce(
      "Your session has expired. Please log in again."
    );

    render(<StudentParentLogin />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your session has expired. Please log in again."
    );
  });

  test("displays backend error message when Student/Parent role is incompatible without mutating selected role", async () => {
    axios.post.mockRejectedValueOnce({
      response: {
        data: { message: "The selected role does not match this account." },
      },
    });

    render(<StudentParentLogin />);
    fireEvent.change(screen.getByLabelText("Email or Username"), {
      target: { value: "admin@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /role/i }));
    fireEvent.click(screen.getByRole("button", { name: "Student" }));
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The selected role does not match this account."
      );
    });
    expect(screen.getByRole("button", { name: "Role" })).toHaveTextContent(
      "Student"
    );
  });
});
