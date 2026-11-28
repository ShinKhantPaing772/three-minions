"use client";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="print:hidden rounded-md border px-4 py-2 text-sm">
      Print this page
    </button>
  );
}
