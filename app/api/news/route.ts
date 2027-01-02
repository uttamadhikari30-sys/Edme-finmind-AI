import { NextResponse } from "next/server";
import { refuseNonMember } from "@/lib/auth";
import { getInsuranceNews } from "@/lib/insurance-news";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The market headlines for the dashboard, which asks for them once it is on the screen. */
export async function GET() {
  return (await refuseNonMember()) ?? NextResponse.json(await getInsuranceNews());
}
