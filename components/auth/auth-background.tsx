/** The sign-in backdrop: deep ink with the engraved line-work. */
export default function AuthBackground() {
  return <div className="fm-engraved pointer-events-none absolute inset-0" style={{ position: "absolute", background: "var(--hero-grad)", ["--engrave" as string]: "rgb(255 255 255 / 0.08)" }} />;
}
