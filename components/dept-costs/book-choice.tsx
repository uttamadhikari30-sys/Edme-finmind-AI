"use client";

import Choice from "@/components/ui/choice";
import Pick from "@/components/ui/pick";
import type { Book } from "@/lib/dept-costs/model";

/** AOP or actual, and its financial year: the same two controls on both cost pages. */
export default function BookChoice({ years, book, fy, onBook, onYear }: { years: Record<Book, string[]>; book: Book; fy: string; onBook: (b: Book) => void; onYear: (fy: string) => void }) {
  return (
    <>
      <Choice label="AOP or Actual" value={book} options={[{ id: "aop", label: "AOP" }, { id: "actual", label: "Actual" }]} onChange={(b) => b !== book && onBook(b)} />
      <Pick label={`Financial year of the ${book === "aop" ? "AOP" : "actual"}`} value={fy} onChange={(y) => y !== fy && onYear(y)}>{years[book].map((y) => <option key={y} value={y}>{y}</option>)}</Pick>
    </>
  );
}
