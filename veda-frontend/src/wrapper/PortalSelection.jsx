import { Link } from "react-router-dom";
import {
  FiArrowRight,
  FiBookOpen,
  FiBriefcase,
  FiSettings,
  FiUsers,
} from "react-icons/fi";

const PORTALS = [
  {
    key: "admin-staff",
    title: "Admin & Staff Login",
    description:
      "For school management, teachers and staff members (e.g. Super Admin, Admin, Teacher, Accountant, Receptionist, Librarian).",
    to: "/login",
    icon: FiBriefcase,
    iconClassName: "bg-indigo-100 text-indigo-700",
    cardClassName: "hover:border-indigo-300",
  },
  {
    key: "parent-student",
    title: "Parent & Student Login",
    description:
      "For parents and students to access their respective dashboards.",
    to: "/student-parent-login",
    icon: FiUsers,
    iconClassName: "bg-blue-100 text-blue-700",
    cardClassName: "hover:border-blue-300",
  },
  {
    key: "create-school",
    title: "Create School",
    description:
      "Get started by creating your school account and set up your instance.",
    to: "/onboarding/step-1",
    icon: FiBookOpen,
    iconClassName: "bg-emerald-100 text-emerald-700",
    cardClassName: "hover:border-emerald-300",
  },
  {
    key: "vendor-portal",
    title: "Vendor Portal",
    description:
      "For VedaSchool platform vendors to manage onboarded schools, usage, and system health.",
    to: "/vendor",
    icon: FiSettings,
    iconClassName: "bg-purple-100 text-purple-700",
    cardClassName: "hover:border-purple-300",
  },
];

export default function PortalSelection() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/40 to-blue-50 flex flex-col">
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="w-full max-w-5xl">
          <div className="text-center mb-10">
            <div className="flex justify-center mb-6">
              <img
                src={`${process.env.PUBLIC_URL}/VedaSchool-Light-theme.svg`}
                alt="VedaSchool"
                className="h-16 sm:h-20 w-auto"
              />
            </div>
            <p className="inline-flex items-center rounded-full border border-indigo-100 bg-white/80 px-4 py-1.5 text-xs font-semibold tracking-wide text-indigo-700 shadow-sm">
              VedaSchool
            </p>
            <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900">
              Choose the right portal to continue
            </h1>
            <p className="mt-3 text-sm sm:text-base text-gray-600 max-w-2xl mx-auto">
              Select your portal to sign in or get started with VedaSchool.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            {PORTALS.map((portal) => {
              const Icon = portal.icon;
              const className = `group relative flex items-start gap-4 rounded-2xl border border-gray-200 bg-white p-6 sm:p-7 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${portal.cardClassName}`;
              const content = (
                <>
                  <div
                    className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl ${portal.iconClassName}`}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-lg font-semibold text-gray-900 group-hover:text-indigo-700 transition-colors">
                        {portal.title}
                      </h2>
                      <FiArrowRight
                        className="mt-1 h-5 w-5 flex-shrink-0 text-gray-400 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-indigo-600"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-2 text-sm leading-6 text-gray-600">
                      {portal.description}
                    </p>
                  </div>
                </>
              );

              if (portal.href) {
                return (
                  <a key={portal.key} href={portal.href} className={className}>
                    {content}
                  </a>
                );
              }

              return (
                <Link key={portal.key} to={portal.to} className={className}>
                  {content}
                </Link>
              );
            })}
          </div>

          <p className="mt-10 text-center text-xs text-gray-500">
            © {new Date().getFullYear()} VedaSchool. All rights reserved.
          </p>
        </div>
      </main>
    </div>
  );
}
