import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AdminList from "./AdminList";
import ViewAdmin from "./ViewAdmin";
import { superadminIdentityAPI } from "../../services/superadminIdentityAPI";

const mockNavigate = jest.fn();

jest.mock(
  "react-router-dom",
  () => ({
    Link: ({ children, to, ...props }) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
    useNavigate: () => mockNavigate,
    useLocation: () => ({ pathname: "/superadmin-front/identity-access/admins", state: null }),
    useParams: () => ({ id: "pa-self" }),
  }),
  { virtual: true }
);

jest.mock("../../access/AuthProvider", () => ({
  useAuth: () => ({ userId: "super-user-1", role: "superadmin" }),
}));

jest.mock("./hooks/useIdentityMeta", () => () => ({
  meta: { adminTypes: ["School Admin", "Academic Admin"] },
  defaultSchool: "Veda Academy",
}));

jest.mock("../../services/superadminIdentityAPI", () => ({
  superadminIdentityAPI: {
    listAdmins: jest.fn(),
    getAdmin: jest.fn(),
    updateStatus: jest.fn(),
    deleteAdmin: jest.fn(),
  },
}));

const SELF_ADMIN = {
  _id: "pa-self",
  userId: "super-user-1",
  fullName: "Owner Super Admin",
  email: "owner@veda.com",
  employeeId: "ADM-2026-001",
  adminType: "School Admin",
  school: "Veda Academy",
  status: "active",
  inviteStatus: "accepted",
  acceptedAt: "2026-12-01T00:00:00.000Z",
  isDraft: false,
  isSelf: true,
  isSuperAdmin: true,
};

const OTHER_ACTIVE_ADMIN = {
  _id: "pa-other-1",
  userId: "admin-user-2",
  fullName: "Alice Admin",
  email: "alice@veda.com",
  employeeId: "ADM-2026-002",
  adminType: "Academic Admin",
  school: "Veda Academy",
  status: "active",
  inviteStatus: "accepted",
  acceptedAt: "2026-12-01T00:00:00.000Z",
  isDraft: false,
  isSelf: false,
  isSuperAdmin: false,
};

const OTHER_INACTIVE_ADMIN = {
  _id: "pa-other-2",
  userId: "admin-user-3",
  fullName: "Bob Admin",
  email: "bob@veda.com",
  employeeId: "ADM-2026-003",
  adminType: "Finance Admin",
  school: "Veda Academy",
  status: "inactive",
  inviteStatus: "accepted",
  acceptedAt: "2026-12-01T00:00:00.000Z",
  isDraft: false,
  isSelf: false,
  isSuperAdmin: false,
};

beforeEach(() => {
  jest.clearAllMocks();
});

test("AdminList disables self delete/deactivate buttons, shows protection message, and confirms actions on other admins", async () => {
  superadminIdentityAPI.listAdmins.mockResolvedValue({
    success: true,
    data: [SELF_ADMIN, OTHER_ACTIVE_ADMIN, OTHER_INACTIVE_ADMIN],
  });
  superadminIdentityAPI.updateStatus.mockResolvedValue({ success: true });
  superadminIdentityAPI.deleteAdmin.mockResolvedValue({ success: true });

  render(<AdminList />);

  await screen.findByText("Owner Super Admin");

  // Clear self-protection message is displayed
  expect(
    screen.getByText("You cannot delete or deactivate your own Super Admin account.")
  ).toBeInTheDocument();

  // Own Super Admin buttons are disabled and never trigger API calls
  const disabledButtons = screen.getAllByTitle(
    "You cannot delete or deactivate your own Super Admin account."
  );
  expect(disabledButtons).toHaveLength(2);
  disabledButtons.forEach((btn) => {
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
  });
  expect(superadminIdentityAPI.updateStatus).not.toHaveBeenCalled();
  expect(superadminIdentityAPI.deleteAdmin).not.toHaveBeenCalled();

  // Deactivating another admin opens confirmation modal before calling API
  const deactivateButtons = screen.getAllByTitle("Deactivate");
  expect(deactivateButtons).toHaveLength(1);
  fireEvent.click(deactivateButtons[0]);

  expect(screen.getByText("Deactivate Admin Account")).toBeInTheDocument();
  expect(superadminIdentityAPI.updateStatus).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Deactivate Admin" }));
  await waitFor(() => {
    expect(superadminIdentityAPI.updateStatus).toHaveBeenCalledWith("pa-other-1", "inactive");
  });

  // Reactivating inactive admin works
  const activateButton = screen.getByTitle("Activate");
  fireEvent.click(activateButton);
  await waitFor(() => {
    expect(superadminIdentityAPI.updateStatus).toHaveBeenCalledWith("pa-other-2", "active");
  });

  // Deleting another admin opens confirmation modal before calling API
  const deleteButtons = screen.getAllByTitle("Delete");
  expect(deleteButtons).toHaveLength(2);
  fireEvent.click(deleteButtons[0]);

  expect(screen.getByText("Delete Admin Account")).toBeInTheDocument();
  expect(superadminIdentityAPI.deleteAdmin).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Delete Admin" }));
  await waitFor(() => {
    expect(superadminIdentityAPI.deleteAdmin).toHaveBeenCalledWith("pa-other-1");
  });
});

test("ViewAdmin disables Delete and Deactivate for own Super Admin account and displays protection message", async () => {
  superadminIdentityAPI.getAdmin.mockResolvedValue({
    success: true,
    data: SELF_ADMIN,
  });

  render(<ViewAdmin />);

  await screen.findByText("View Admin");

  expect(
    screen.getByText("You cannot delete or deactivate your own Super Admin account.")
  ).toBeInTheDocument();

  expect(screen.getByRole("button", { name: /Deactivate/i })).toBeDisabled();
  expect(screen.getByRole("button", { name: /Delete/i })).toBeDisabled();
});
