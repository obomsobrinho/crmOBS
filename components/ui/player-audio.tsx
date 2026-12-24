"use client";

import * as React from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { BARRAS, ondaDoAudio, type Onda } from "@/lib/onda-audio";
import { Button } from "./button";

const VELOCIDADES = [1, 1.5, 2];
const LISA = Array.from({ length: BARRAS }, () => 0);

// Um áudio por vez: tocar um para o outro.
let tocandoAgora: HTMLAudioElement | null = null;

const relogio = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Player de mensagem de voz, no lugar do `<audio controls>` do navegador (24/12/2026): tocar,
 * a onda real do áudio (clicar ou arrastar pula), o tempo e a velocidade. O arquivo só é lido
 * quando o player aparece na tela. `chave` identifica o arquivo quando a URL muda (assinada).
 */
export function PlayerAudio({
  src,
  chave = src,
  segundos,
  className,
}: {
  src: string;
  chave?: string;
  /** A duração já conhecida (a gravação da bancada). */
  segundos?: number;
  className?: string;
}) {
  const caixa = React.useRef<HTMLDivElement>(null);
  const audio = React.useRef<HTMLAudioElement>(null);
  const [onda, setOnda] = React.useState<Onda | null>(null);
  const [semOnda, setSemOnda] = React.useState(false);
  const [doArquivo, setDoArquivo] = React.useState(0);
  const [tocando, setTocando] = React.useState(false);
  const [tempo, setTempo] = React.useState(0);
  const [velocidade, setVelocidade] = React.useState(1);
  const [falhou, setFalhou] = React.useState(false);

  React.useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    let vivo = true;
    const olho = new IntersectionObserver((entradas) => {
      if (!entradas.some((e) => e.isIntersecting)) return;
      olho.disconnect();
      void ondaDoAudio(chave, src).then((o) => {
        if (!vivo) return;
        setOnda(o);
        setSemOnda(o === null);
      });
    });
    olho.observe(el);
    return () => {
      vivo = false;
      olho.disconnect();
    };
  }, [chave, src]);

  // O `timeupdate` vem 4 vezes por segundo, e a onda andaria aos pulos.
  React.useEffect(() => {
    if (!tocando) return;
    let quadro = 0;
    const andar = () => {
      if (audio.current) setTempo(audio.current.currentTime);
      quadro = requestAnimationFrame(andar);
    };
    quadro = requestAnimationFrame(andar);
    return () => cancelAnimationFrame(quadro);
  }, [tocando]);

  const duracao = onda?.segundos || segundos || doArquivo;
  const parte = duracao > 0 ? Math.min(1, tempo / duracao) : 0;

  const alternar = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    if (tocandoAgora !== a) tocandoAgora?.pause();
    tocandoAgora = a;
    a.playbackRate = velocidade;
    a.play().catch((e: unknown) => {
      // Pausar antes de começar a tocar também rejeita, e não é falha.
      if ((e as DOMException)?.name !== "AbortError") setFalhou(true);
    });
  };
  const trocarVelocidade = () => {
    const nova = VELOCIDADES[(VELOCIDADES.indexOf(velocidade) + 1) % VELOCIDADES.length];
    setVelocidade(nova);
    if (audio.current) audio.current.playbackRate = nova;
  };

  return (
    <div ref={caixa} data-slot="player-audio" className={cn("flex w-64 max-w-full items-center gap-3", className)}>
      <Button
        variant="nu"
        size="none"
        onClick={alternar}
        aria-label={tocando ? "Pausar áudio" : "Ouvir áudio"}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--chip-ativo-bg)] text-[var(--chip-ativo-fg)] transition-opacity hover:opacity-85"
      >
        {tocando ? <Pause size={17} fill="currentColor" strokeWidth={0} /> : <Play size={17} fill="currentColor" strokeWidth={0} className="translate-x-px" />}
      </Button>
      <div className="min-w-0 flex-1">
        <div className="relative flex h-7 items-center justify-between rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-ink">
          {(onda?.picos ?? LISA).map((p, i) => (
            <span
              key={i}
              aria-hidden
              className={cn("w-[3px] shrink-0 rounded-full", (i + 0.5) / BARRAS <= parte ? "bg-brand-ink" : "bg-ink-faint")}
              style={{ height: 3 + p * 23 }}
            />
          ))}
          <input
            type="range"
            min={0}
            max={duracao || 1}
            step={0.1}
            value={Math.min(tempo, duracao || 1)}
            disabled={!duracao}
            onChange={(e) => {
              const t = Number(e.target.value);
              setTempo(t);
              if (audio.current) audio.current.currentTime = t;
            }}
            aria-label="Posição do áudio"
            aria-valuetext={`${relogio(tempo)} de ${relogio(duracao)}`}
            className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
          />
        </div>
        <div className="mt-0.5 flex h-5 items-center justify-between text-legenda text-ink-2 tabular-nums">
          {falhou ? (
            <span role="alert">Não deu para tocar este áudio.</span>
          ) : (
            <span data-slot="player-tempo">{duracao ? relogio(tocando || tempo > 0 ? tempo : duracao) : ""}</span>
          )}
          <Button
            variant="nu"
            size="none"
            onClick={trocarVelocidade}
            aria-label={`Velocidade ${String(velocidade).replace(".", ",")}x, trocar`}
            className="relative rounded-full bg-[var(--active-bg)] px-2 leading-5 font-semibold text-ink-2 after:absolute after:-inset-2 hover:text-ink"
          >
            {String(velocidade).replace(".", ",")}x
          </Button>
        </div>
      </div>
      <audio
        ref={audio}
        src={src}
        // Com a onda, a duração já veio dela; sem ela, o navegador lê só o começo do arquivo.
        preload={semOnda ? "metadata" : "none"}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDoArquivo(e.currentTarget.duration)}
        onPlay={() => setTocando(true)}
        onPause={() => setTocando(false)}
        onEnded={() => {
          setTocando(false);
          setTempo(0);
          if (audio.current) audio.current.currentTime = 0;
        }}
        className="hidden"
      />
    </div>
  );
}
