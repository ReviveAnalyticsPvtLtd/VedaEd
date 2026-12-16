import React from "react";
import { Link } from "react-router-dom";
import { VENDOR_LOGO } from "../../app/vendorConstants";

export default function SignOutPage() {
  return (
    <div style={{ maxWidth: 520, margin: "40px auto" }}>
      <div className="w-full border border-[#e4e4e7] bg-white p-8">
        <img src={VENDOR_LOGO} alt="VedaSchool" className="w-[220px]" />
        <h1 className="mt-[22px] mb-2.5 text-[28px] font-semibold text-[#18181b]">Signed out (demo)</h1>
        <p className="text-[13px] text-[#3f3f46]">This is a UI-only sign-out state. Authentication is not connected in this phase.</p>
        <Link className="mt-[15px] inline-block rounded border border-[#4c20e9] bg-[#4c20e9] px-3.5 py-2 font-medium text-white no-underline hover:bg-[#27068c]" to="/vendor/overview">Return to demo workspace</Link>
      </div>
    </div>
  );
}
