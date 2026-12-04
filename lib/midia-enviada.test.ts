import { describe, expect, it } from "vitest";
import { ACCEPT_DA_MIDIA_ENVIADA, extensaoDaMidiaEnviada } from "@/lib/midia-enviada";

describe("extensaoDaMidiaEnviada: lista fechada do WhatsApp", () => {
  it.each([
    ["foto.JPG", "jpg"],
    ["foto.jpeg", "jpeg"],
    ["print.png", "png"],
    ["video.mp4", "mp4"],
    ["clip.3gp", "3gp"],
    ["audio.ogg", "ogg"],
    ["nota.m4a", "m4a"],
    ["orcamento.final.pdf", "pdf"],
    ["planilha.xlsx", "xlsx"],
    ["contrato.docx", "docx"],
    ["slides.pptx", "pptx"],
    ["lista.txt", "txt"],
  ])("aceita %s", (nome, ext) => {
    expect(extensaoDaMidiaEnviada(nome)).toBe(ext);
  });

  it.each([
    "instalador.exe",
    "script.js",
    "pagina.html",
    "imagem.svg",
    "arquivo.zip",
    "anim.gif",
    "foto.jpg.exe",
    "sem-extensao",
    ".bashrc",
    "nome.constructor",
    "nome.__proto__",
    "",
  ])("recusa %j", (nome) => {
    expect(extensaoDaMidiaEnviada(nome)).toBeNull();
  });

  it("o accept do composer tem a mesma lista", () => {
    expect(ACCEPT_DA_MIDIA_ENVIADA.split(",")).toContain(".pdf");
    expect(ACCEPT_DA_MIDIA_ENVIADA).not.toContain(".exe");
  });
});
