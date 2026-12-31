import { redirect } from "next/navigation";

/** The review of the ledger is part of closing a month. */
export default function ControlsPage() {
  redirect("/month-close#review");
}
