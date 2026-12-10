"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-dark">
      Imprimir / salvar PDF
    </button>
  );
}
