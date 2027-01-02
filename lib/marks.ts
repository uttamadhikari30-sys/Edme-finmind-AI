/** Three figures have one colour in the whole software: this year's AOP is blue, what is actual is green, and the AOP
 *  being planned, with its growth, is gold. On screen the name is a class of the column heading, and its cells follow
 *  (tailwind.config.ts, globals.css). Here are the same colours for Excel. */
export type Mark = "aop" | "act" | "hi";

export const MARK_FILL: Record<Mark, { /** With white text. */ head: string; cell: string; /** A total. */ sum: string }> = {
  aop: { head: "FF2F5FC4", cell: "FFE3ECFB", sum: "FFCFDDF7" },
  act: { head: "FF1F7A4D", cell: "FFE4F4EA", sum: "FFCBE8D6" },
  hi: { head: "FF9A6B00", cell: "FFFFF6DD", sum: "FFFCEBB6" },
};
