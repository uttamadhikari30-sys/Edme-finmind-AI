import type { Metadata } from "next";
import { Anek_Latin, Instrument_Sans } from "next/font/google";
import "./globals.css";
import "./themes.css";

// Text. The variable names are older than the faces: the whole app refers to them.
const text = Instrument_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-dm-sans", display: "swap" });

// Titles and figures: Anek, drawn in Mumbai, with a proper ₹ and a width axis.
const display = Anek_Latin({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-cormorant", display: "swap" });

export const metadata: Metadata = {
  title: "FINMIND AI · Edme Insurance Brokers Limited",
  description:
    "FINMIND AI — Edme MIS Platform. Financial intelligence, P&L, variance and forecasting for Edme Insurance Brokers Limited.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${text.variable} ${display.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var d=document.documentElement;var t=localStorage.getItem('fm-ink');if(t&&t!=='peacock')d.setAttribute('data-theme',t);var m=localStorage.getItem('fm-mode')||'dark';if(m==='system'){m=window.matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';}if(m==='dark')d.setAttribute('data-mode','dark');}catch(e){}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
