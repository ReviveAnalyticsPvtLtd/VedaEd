import React from "react";
export default function ErrorState({ title = "Unable to load data", message = "Something went wrong. Please try again." }) {
  return <div className="my-3 border-l-[3px] border-[#d4d4d8] bg-[#fafafa] px-3.5 py-3 text-[13px] text-[#3f3f46]" role="alert"><strong>{title}</strong><div>{message}</div></div>;
}
