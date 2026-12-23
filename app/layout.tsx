import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// The font files live in ./fonts, so neither the build nor the running app
// needs Google Fonts. `variable` exposes each font as a CSS custom property;
// tailwind.config.js maps font-sans / font-display to these variables.
// The icon font (Material Symbols) is declared in globals.css.
const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/JetBrainsMonoVariable.woff2",
  weight: "100 800",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Weather Dashboard",
  description: "Y-NAXII weather monitoring dashboard",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-surface-base text-on-surface font-sans min-h-screen">
        {children}
      </body>
    </html>
  );
}