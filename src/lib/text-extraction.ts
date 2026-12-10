import mammoth from "mammoth";
import ExcelJS from "exceljs";

const TEXT_EXTENSIONS = new Set([".txt", ".md"]);
// 200k caracteres cobre a esmagadora maioria dos relatórios técnicos reais
// (um documento de ~100 páginas gira em torno de 200-300k caracteres) —
// bem acima do limite anterior (20k), que cortava relatórios de projeto
// detalhado e memoriais de cálculo bem antes do fim. O parsing já processa
// o documento inteiro antes de truncar (pdf-parse não tem como "parar
// cedo"), então esse aumento não pesa no tempo de extração — só no
// tamanho do texto guardado.
//
// Subiu para 500 mil (~250 páginas): relatórios de projeto e estudos de
// viabilidade com anexos passavam de 200k e eram cortados no meio. A IA lê o
// texto em páginas de 20k, e as telas não carregam o texto (omit), então o
// tamanho guardado não pesa nas listagens.
const MAX_CHARS = 500_000;

/**
 * Extrai texto plano de um arquivo para alimentar a busca e o simulador de
 * IA. Suporta .txt/.md (leitura direta), .docx (via mammoth), .xlsx (via
 * exceljs, concatenando o conteúdo textual das células) e .pdf (via
 * pdf-parse — mesma biblioteca usada para transcrever o texto oficial do
 * GISTM em `scripts/extract-official-pdf.mjs`). Falha na extração (PDF
 * escaneado sem camada de texto, por exemplo) ou outros formatos (imagens
 * etc.) retornam null — a leitura de IA cai de volta para usar apenas os
 * metadados (título/tipo) desses documentos.
 */
export async function extractText(buffer: Buffer, ext: string): Promise<string | null> {
  const normalizedExt = ext.toLowerCase();

  try {
    if (TEXT_EXTENSIONS.has(normalizedExt)) {
      return buffer.toString("utf-8").slice(0, MAX_CHARS);
    }

    if (normalizedExt === ".docx") {
      const result = await mammoth.extractRawText({ buffer });
      return result.value.slice(0, MAX_CHARS);
    }

    if (normalizedExt === ".xlsx") {
      const workbook = new ExcelJS.Workbook();
      // exceljs tipa `.load` contra uma versão ligeiramente diferente do
      // Buffer do Node; o valor em tempo de execução é compatível.
      await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
      const parts: string[] = [];
      workbook.eachSheet((sheet) => {
        parts.push(`# ${sheet.name}`);
        sheet.eachRow((row) => {
          const cells = (row.values as unknown[])
            .slice(1)
            .map((v) => (v === null || v === undefined ? "" : String(v)))
            .filter(Boolean);
          if (cells.length > 0) parts.push(cells.join(" | "));
        });
      });
      return parts.join("\n").slice(0, MAX_CHARS);
    }

    if (normalizedExt === ".pdf") {
      // Import dinâmico: pdf-parse/pdfjs tocam DOMMatrix no load do módulo.
      // Carregar só no ramo PDF evita derrubar a listagem de documentos.
      // CanvasFactory (pdf-parse/worker + @napi-rs/canvas) polyfilla o Node.
      const { CanvasFactory } = await import("pdf-parse/worker");
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: buffer, CanvasFactory });
      try {
        const result = await parser.getText();
        // Marca o número de cada página ("[p. 12]") para a IA poder citar a
        // página da evidência, como numa Gap Analysis.
        const text = (
          result.pages?.length
            ? result.pages.map((pg) => `[p. ${pg.num}]\n${pg.text}`).join("\n\n")
            : result.text
        ).trim();
        const hasContent = text.replace(/\[p\. \d+\]/g, "").trim().length > 0;
        return hasContent ? text.slice(0, MAX_CHARS) : null;
      } finally {
        await parser.destroy();
      }
    }
  } catch {
    // Arquivo corrompido ou em formato inesperado: segue sem texto extraído.
    return null;
  }

  return null;
}
