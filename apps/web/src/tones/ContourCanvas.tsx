import { buildContour, type PitchFrame, type WordPlot } from '@tonelab/pitch';
import { useEffect, useRef, type RefObject } from 'react';

interface Props {
  framesRef: RefObject<PitchFrame[]>;
  recording: boolean;
  /** Result to draw once recording has stopped. */
  plot: WordPlot | null;
  maxSeconds: number;
  label: string;
}

/** Vertical range of the plot, semitones either side of the speaker's median pitch. */
const RANGE_ST = 12;

interface Palette {
  grid: string;
  text: string;
  user: string;
  reference: string;
}

function readPalette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    grid: v('--grid'),
    text: v('--muted'),
    user: v('--accent'),
    reference: v('--reference'),
  };
}

/**
 * Pitch contour plot. Draws on its own requestAnimationFrame loop from `framesRef`,
 * so live updates never go through React rendering.
 */
export function ContourCanvas({ framesRef, recording, plot, maxSeconds, label }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    let palette = readPalette(canvas);
    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      palette = readPalette(canvas);
    };

    const y = (st: number) => height / 2 - (st / RANGE_ST) * (height / 2 - 12);

    const drawGrid = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.grid;
      ctx.fillStyle = palette.text;
      ctx.font = '11px system-ui, sans-serif';
      for (let st = -RANGE_ST; st <= RANGE_ST; st += 4) {
        const yy = Math.round(y(st)) + 0.5;
        ctx.globalAlpha = st === 0 ? 1 : 0.5;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(width, yy);
        ctx.stroke();
        ctx.fillText(`${st > 0 ? '+' : ''}${st}`, 4, yy - 3);
      }
      ctx.globalAlpha = 1;
    };

    const drawSeries = (
      values: (number | null)[],
      x: (i: number) => number,
      color: string,
      lineWidth: number,
      dash: number[] = [],
    ) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash(dash);
      ctx.beginPath();
      let pen = false;
      values.forEach((v, i) => {
        if (v === null) {
          pen = false;
          return;
        }
        const clamped = Math.max(-RANGE_ST, Math.min(RANGE_ST, v));
        if (pen) ctx.lineTo(x(i), y(clamped));
        else ctx.moveTo(x(i), y(clamped));
        pen = true;
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    let raf = 0;
    const frame = () => {
      drawGrid();
      if (recording) {
        // Live: whole recording window on the x axis, centred on the running median.
        const frames = framesRef.current ?? [];
        const { points } = buildContour(frames);
        drawSeries(
          points.map((p) => p.st),
          (i) => (points[i]!.t / maxSeconds) * width,
          palette.user,
          3,
        );
        schedule();
      } else if (plot) {
        // Result: zoom onto the voiced span, template underneath, user on top.
        const n = plot.user.length;
        const pad = 24;
        const x = (i: number) => pad + (i / (n - 1)) * (width - 2 * pad);
        drawSeries(plot.reference, x, palette.reference, 10, []);
        drawSeries(plot.user, x, palette.user, 3);
      }
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    };

    // Resizing clears a canvas, and the observer also fires once right after `observe`,
    // so a finished result has to be drawn again every time.
    const observer = new ResizeObserver(() => {
      resize();
      schedule();
    });
    observer.observe(canvas);
    resize();
    schedule();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [framesRef, recording, plot, maxSeconds]);

  return <canvas ref={canvasRef} className="contour" role="img" aria-label={label} />;
}
